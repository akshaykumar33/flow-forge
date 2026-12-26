'use client';

import {
  CornersOut,
  Cursor,
  FolderOpen,
  Hand,
  MagicWand,
  Minus,
  Plus,
  Shapes,
} from '@phosphor-icons/react';
import { pickFile } from '../actions';
import { CHARTS } from '../charts';
import { EXAMPLES } from '../examples';
import { IconButton } from '../ui/IconButton';
import { Inspector } from './Inspector';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent,
  type PointerEvent,
  type WheelEvent,
} from 'react';
import { isSymbol } from '@flowforge/core';
import { flattenOutline, type Point } from '@flowforge/layout';
import { connectorPath, themes, type Tone } from '@flowforge/renderer';
import { planFlow, type PlaybackState } from '@flowforge/simulator';
import { FlowBar } from '../flow/FlowBar';
import { FlowOverlay } from '../flow/overlay';
import { useMedia, usePlayback, useReducedMotion } from '../flow/usePlayback';
import { sanitizeSvg } from '../sanitize';
import { useEditor } from '../store';
import { Glyph } from '../ui/Glyph';
import { showTrace, TONE_NAMES, tonesIn, traceNode, traceTone } from '../trace';
import { copyText, duplicate, moveNodes, paste, tidyUp } from '../arrange';
import { edgeAt, hit, titleAt, within } from '../hit';
import { around, groupsWithin, membersOf, middleOf, snap } from '../placing';
import { CanvasMenu } from './CanvasMenu';
import { DiagramTools, EdgeBar, DROP_REACH, type Moving } from './CanvasTools';
import { SelectionBar } from './SelectionBar';
import { Minimap } from './Minimap';
import { DRAG_TYPE, getDragged, place, removeSelection, setDragged } from '../editing';

const MIN_ZOOM = 0.2;
const MAX_ZOOM = 4;
/** Space the floating controls need, so a fitted diagram never starts underneath them. */
const MARGIN = { x: 40, top: 44, bottom: 116 };
/** Width covered by the inspector card, including its margins. */
const INSPECTOR = 332;
const NARROW = 768;
/** Zoom at which 14px labels are still comfortable to read on a phone. */
const READABLE = 0.75;
/** How near another node's edge or middle a move is pulled onto it, in screen pixels. */
const SNAP_REACH = 6;
/** How far an arrow key moves the selection, and how long after the last press it is written. */
const NUDGE = 8;
const NUDGE_DELAY_MS = 300;
const ARROWS: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};
/** Whether keys pressed there belong to something else: a field, a menu, a dialog. */
const isBusy = (target: EventTarget | null) =>
  target instanceof Element &&
  target.closest(
    'input, textarea, select, [contenteditable="true"], [role="menu"], [role="dialog"], [role="listbox"]',
  ) !== null;

interface Press {
  /** Where the pointer is, and where it went down. */
  x: number;
  y: number;
  start: Point;
  moved: boolean;
  /** What dragging does. */
  does: 'pan' | 'move' | 'select';
  ids: readonly string[];
  /** Pressing with one of these keys adds to the selection, or takes away from it. */
  adding: boolean;
  /** Pressed with the right button: a menu, unless it moves. */
  right: boolean;
  target: EventTarget;
  /** The menu was asked for while the button is still down, as Linux and macOS do. */
  menu?: boolean;
  nodeId?: string;
}

/** What dragging on the empty canvas does: select an area, or move the view. */
type Tool = 'select' | 'hand';

/** What a frame around some nodes leaves selected. */
function framed(
  before: readonly string[],
  inside: readonly string[],
  keys: { shiftKey: boolean; altKey: boolean; ctrlKey: boolean; metaKey: boolean },
): string[] {
  if (keys.shiftKey && keys.altKey) return before.filter((id) => !inside.includes(id));
  const adding = keys.shiftKey || keys.ctrlKey || keys.metaKey;
  return adding ? [...new Set([...before, ...inside])] : [...inside];
}

const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

/**
 * Shows the renderer's own SVG (ADR-0008), so what you see is what you export. The SVG is escaped
 * by construction and sanitised again before insertion; interaction is added around it.
 */
export function Canvas() {
  const { source, svg, movingSvg, moving, look, model, layout, theme, selectedId, select, reveal } =
    useEditor();
  const { selectEdge, selectedEdgeId, selectMany, selectedIds, startRename, showTab, documentKey } =
    useEditor();
  const { chart, flowFrom, setFlowFrom, playRequest, openSource } = useEditor();
  const safeSvg = useMemo(() => {
    const shown = moving ? movingSvg : svg;
    return shown ? sanitizeSvg(shown) : '';
  }, [svg, movingSvg, moving]);
  // One object per diagram: React would re-insert the markup, and drop the flow overlay, whenever
  // this object's identity changed.
  const html = useMemo(() => ({ __html: safeSvg }), [safeSvg]);
  const viewport = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ x: 0, y: 0, zoom: 1 });
  /** Programmatic moves glide; dragging and zooming must track the pointer exactly. */
  const [glide, setGlide] = useState(false);
  const [box, setBox] = useState({ width: 0, height: 0 });
  // The node under the pointer is read at press time: pointer capture retargets later events.
  const drag = useRef<Press | undefined>(undefined);
  const [moved, setMoving] = useState<Moving>();
  // What was dropped stays where it is on screen until the new drawing takes over.
  const carried = moved?.layout === layout ? moved : undefined;
  /** The frame being drawn around nodes, in the drawing, and what it would leave selected. */
  const [frame, setFrame] = useState<{ from: Point; to: Point; picked: readonly string[] }>();
  const [chosen, setChosen] = useState<Tool>();
  /** The space bar turns the pointer into a hand for as long as it is held. */
  const [spacing, setSpacing] = useState(false);
  // On a touch screen dragging moves the view, as everywhere else there, until someone asks.
  const touch = useMedia('(pointer: coarse)');
  const tool = chosen ?? (touch || chart !== undefined ? 'hand' : 'select');
  const [menuAt, setMenuAt] = useState<Point>();

  const lastClick = useRef<{ at: number; x: number; y: number; nodeId?: string }>({
    at: -Infinity,
    x: 0,
    y: 0,
  });

  const width = layout?.width;
  const height = layout?.height;
  /** True until the user pans or zooms: then the view is theirs, and is only nudged. */
  const fitted = useRef(true);
  const fit = useCallback(
    (automatic: boolean) => {
      const box = viewport.current?.getBoundingClientRect();
      if (!box || !width || !height) return;
      const wide = box.width >= NARROW;
      const margin = wide ? MARGIN.x : 16;
      const free = {
        width: box.width - 2 * margin,
        height: box.height - MARGIN.top - MARGIN.bottom,
      };
      const whole = Math.min(free.width / width, free.height / height, 1.5);
      // On a small screen, readable text with some panning beats a complete but illegible diagram.
      const zoom = clampZoom(automatic && !wide ? Math.max(whole, READABLE) : whole);
      fitted.current = true;
      setView({
        zoom,
        x: margin + Math.max(0, (free.width - width * zoom) / 2),
        y: MARGIN.top + Math.max(0, (free.height - height * zoom) / 2),
      });
    },
    [width, height],
  );

  // Re-fit when the diagram's size or the canvas changes, never while the user has their own view. Not on every edit, because most edits keep the same layout size.
  const shown = useRef('');
  const keepsPlace = useRef(false);
  /** The selection that was last brought into view. Forgotten when the view is fitted again. */
  const settledOn = useRef<{ selectedId?: string | undefined; reveal?: object | undefined }>(
    undefined,
  );
  const last = useRef<{ layout: typeof layout; documentKey: object } | undefined>(undefined);
  useLayoutEffect(() => {
    const before = last.current;
    last.current = { layout, documentKey };
    const origin = layout?.origin;
    keepsPlace.current =
      origin !== undefined && before?.layout !== undefined && before.documentKey === documentKey;
    if (!origin || !keepsPlace.current || before?.layout === layout) return;
    // The corner of the drawing moves when something goes past it. Everything else must not.
    const old = before!.layout!.origin ?? { x: 0, y: 0 };
    if (origin.x === old.x && origin.y === old.y) return;
    setGlide(false);
    setView((v) => ({
      ...v,
      x: v.x + (origin.x - old.x) * v.zoom,
      y: v.y + (origin.y - old.y) * v.zoom,
    }));
  }, [layout, documentKey]);
  useEffect(() => {
    const diagram = `${width}x${height}`;
    const changed = shown.current !== diagram;
    shown.current = diagram;
    // Placed by hand: the drawing stays under the pointer instead.
    if (changed && keepsPlace.current) return;
    if (!changed && !fitted.current) return;
    setGlide(!changed);
    fit(true);
    if (changed) settledOn.current = undefined;
  }, [fit, width, height, box]);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setBox({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(viewport.current!);
    return () => observer.disconnect();
  }, []);

  /** Set while something that was dropped becomes the selection. */
  const dropped = useRef(false);

  const centreOn = useCallback((x: number, y: number) => {
    const box = viewport.current?.getBoundingClientRect();
    if (!box) return;
    setGlide(false);
    fitted.current = false;
    setView((v) => ({ ...v, x: box.width / 2 - x * v.zoom, y: box.height / 2 - y * v.zoom }));
  }, []);

  // Keep the selected node clear of the edges and of the inspector card, moving as little as
  // possible; a canvas that jumps on every click is disorienting.
  useEffect(() => {
    const seen = settledOn.current;
    if (seen && seen.selectedId === selectedId && seen.reveal === reveal) return;
    const node = selectedId && layout?.nodes[selectedId];
    const box = viewport.current?.getBoundingClientRect();
    // A node that was just added is not in the drawing yet. Its turn comes with the next one.
    if (selectedId && !node) return;
    settledOn.current = { selectedId, reveal };
    if (!node || !box) return;
    if (dropped.current) {
      // It was just put there by hand, in full view.
      dropped.current = false;
      return;
    }
    const wide = box.width >= NARROW;
    const right = box.width - (wide ? INSPECTOR : 16);
    const bottom = box.height - (wide ? MARGIN.bottom : box.height * 0.55);
    setGlide(true);
    setView((v) => {
      const near = (at: number, length: number, low: number, high: number) =>
        Math.max(low - at, Math.min(0, high - (at + length)));
      const dx = near(v.x + node.x * v.zoom, node.width * v.zoom, 16, right);
      const dy = near(v.y + node.y * v.zoom, node.height * v.zoom, 16, bottom);
      return dx === 0 && dy === 0 ? v : { ...v, x: v.x + dx, y: v.y + dy };
    });
  }, [selectedId, reveal, layout]);

  // Copies of several nodes may land where nobody is looking.
  useEffect(() => {
    const { layout } = useEditor.getState();
    const box = viewport.current?.getBoundingClientRect();
    const nodes = selectedIds.flatMap((id) => layout?.nodes[id] ?? []);
    if (!box || nodes.length < 2) return;
    const middle = middleOf(around(nodes));
    setView((v) => {
      const seen = nodes.some((n) => {
        const [x, y] = [v.x + (n.x + n.width / 2) * v.zoom, v.y + (n.y + n.height / 2) * v.zoom];
        return x > 0 && x < box.width && y > 0 && y < box.height - MARGIN.bottom;
      });
      if (seen) return v;
      return { ...v, x: box.width / 2 - middle.x * v.zoom, y: box.height / 2 - middle.y * v.zoom };
    });
  }, [selectedIds]);

  const zoomBy = (factor: number, cx?: number, cy?: number) => {
    const box = viewport.current?.getBoundingClientRect();
    if (!box) return;
    setGlide(false);
    fitted.current = false;
    const px = cx ?? box.width / 2;
    const py = cy ?? box.height / 2;
    setView((v) => {
      const zoom = clampZoom(v.zoom * factor);
      const k = zoom / v.zoom;
      return { zoom, x: px - (px - v.x) * k, y: py - (py - v.y) * k };
    });
  };

  const onWheel = (e: WheelEvent<HTMLDivElement>) => {
    const box = viewport.current!.getBoundingClientRect();
    zoomBy(e.deltaY < 0 ? 1.1 : 1 / 1.1, e.clientX - box.left, e.clientY - box.top);
  };

  const toDiagram = (clientX: number, clientY: number): Point => {
    const box = viewport.current!.getBoundingClientRect();
    return {
      x: (clientX - box.left - view.x) / view.zoom,
      y: (clientY - box.top - view.y) / view.zoom,
    };
  };
  /** Where an item from the library is being held. */
  const [dropAt, setDropAt] = useState<Point>();
  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
    e.preventDefault();
    setDropAt(undefined);
    const item = getDragged();
    setDragged(undefined);
    if (!item) return;
    if (!layout) return void place(item, {});
    const at = toDiagram(e.clientX, e.clientY);
    const over = hit(layout, at);
    fitted.current = false;
    void place(item, {
      ...over,
      at,
      edgeId: over.nodeId === undefined ? edgeAt(layout, at, DROP_REACH / view.zoom) : undefined,
    });
  };

  /** Set when the right button moved the view, so that letting go opens no menu. */
  const rightPanned = useRef(false);
  const nodeUnder = (target: EventTarget) =>
    (target as Element).closest('[data-node-id]')?.getAttribute('data-node-id') ?? undefined;
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button > 2) return;
    rightPanned.current = false;
    const at = toDiagram(e.clientX, e.clientY);
    const nodeId = nodeUnder(e.target);
    const group = !nodeId && model && layout ? titleAt(layout, at) : undefined;
    const ids =
      nodeId === undefined
        ? group === undefined
          ? []
          : membersOf(model!, group)
        : selectedIds.includes(nodeId)
          ? selectedIds
          : [nodeId];
    const finger = e.pointerType === 'touch';
    const selecting = (chosen ?? (finger || chart !== undefined ? 'hand' : 'select')) === 'select';
    // A finger pans, unless what it touches is already selected: nodes fill a small screen.
    const holds = selecting || (finger && ids.some((id) => selectedIds.includes(id)));
    const adding = e.shiftKey || e.ctrlKey || e.metaKey;
    const editing = idle && e.button === 0 && !spacing;
    drag.current = {
      x: e.clientX,
      y: e.clientY,
      start: at,
      moved: false,
      does:
        editing && ids.length > 0 && holds
          ? 'move'
          : editing && (selecting || adding) && nodeId === undefined
            ? 'select'
            : 'pan',
      ids,
      adding,
      right: e.button === 2,
      target: e.target,
      ...(nodeId !== undefined && { nodeId }),
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) {
      if (e.pointerType !== 'mouse') return;
      const over = (e.target as Element).closest('[data-node-id]');
      setHovered(over?.getAttribute('data-node-id') ?? undefined);
      return;
    }
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 4) return;
    d.moved = true;
    rightPanned.current = d.right;
    setGlide(false);
    const at = toDiagram(e.clientX, e.clientY);
    if (d.does === 'select') {
      if (!layout) return;
      setHovered(undefined);
      const picked = framed(selectedIds, within(layout, d.start, at), e);
      return setFrame({ from: d.start, to: at, picked });
    }
    if (d.does === 'move') {
      if (!layout) return;
      setHovered(undefined);
      const by = { x: at.x - d.start.x, y: at.y - d.start.y };
      const free = e.ctrlKey || e.metaKey;
      const to = free ? { by, guides: [] } : snap(layout, d.ids, by, SNAP_REACH / view.zoom);
      setMoving({ layout, ids: d.ids, ...to });
      return;
    }
    fitted.current = false;
    d.x = e.clientX;
    d.y = e.clientY;
    setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
  };
  /** Writes a finished move into the source, or a copy when Alt is held. */
  const settle = async ({ ids, by }: Moving, copy: boolean) => {
    fitted.current = false;
    if (copy) {
      setMoving(undefined);
      return duplicate(ids, by);
    }
    if (!ids.every((id) => selectedIds.includes(id))) {
      dropped.current = ids.length === 1;
      selectMany(ids);
    }
    if (!(await moveNodes(ids, by))) setMoving(undefined);
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const press = drag.current;
    drag.current = undefined;
    if (!press) return;
    if (press.moved) {
      if (press.does === 'select') {
        setFrame(undefined);
        if (!layout) return;
        const inside = within(layout, press.start, toDiagram(e.clientX, e.clientY));
        selectMany(framed(selectedIds, inside, e));
      } else if (press.does === 'move' && carried) void settle(carried, e.altKey);
      return;
    }
    if (press.right) {
      if (!press.menu) return;
      const { clientX, clientY } = e;
      press.target.dispatchEvent(
        new window.MouseEvent('contextmenu', {
          bubbles: true,
          cancelable: true,
          button: 2,
          clientX,
          clientY,
        }),
      );
      return;
    }
    // A click: select what was pressed, or clear the selection.
    if (press.adding && press.ids.length > 0) {
      // Not the first half of a double-click.
      lastClick.current = { at: -Infinity, x: 0, y: 0 };
      const { nodeId } = press;
      const taken = nodeId !== undefined && selectedIds.includes(nodeId);
      selectMany(
        taken
          ? selectedIds.filter((id) => id !== nodeId)
          : [...new Set([...selectedIds, ...press.ids])],
      );
      return;
    }
    if (press.nodeId === undefined && press.ids.length > 0) return selectMany(press.ids);
    lastClick.current = {
      at: e.timeStamp,
      x: e.clientX,
      y: e.clientY,
      ...(press.nodeId && { nodeId: press.nodeId }),
    };
    const point = toDiagram(e.clientX, e.clientY);
    const edge = !press.nodeId && layout ? edgeAt(layout, point, 9 / view.zoom) : undefined;
    if (edge) selectEdge(edge);
    else select(press.nodeId);
  };

  const fromId = model?.nodes.some((n) => n.id === flowFrom) ? flowFrom : undefined;
  const planned = useMemo(
    () => (model ? planFlow(model, fromId ? { from: [fromId] } : {}) : { starts: [], stages: [] }),
    [model, fromId],
  );
  // Every render of the diagram makes a new model. Keep the old plan when nothing about the flow
  // changed, so switching theme or renaming does not interrupt playback.
  const [plan, setPlan] = useState(planned);
  if (plan !== planned && JSON.stringify(plan) !== JSON.stringify(planned)) setPlan(planned);

  const { connectors } = look;
  const diagram = useRef<HTMLDivElement>(null);
  const overlay = useRef<FlowOverlay | undefined>(undefined);
  const lastFrame = useRef<PlaybackState | undefined>(undefined);
  const onFrame = useCallback((state: PlaybackState) => {
    lastFrame.current = state;
    overlay.current?.draw(state);
  }, []);
  const playback = usePlayback(plan.stages.length, onFrame);
  const { reset } = playback;
  const idle = playback.state.stage < 0;
  const reducedMotion = useReducedMotion();

  // A different flow starts from the beginning. Declared before the overlay effect below, so the
  // new overlay never draws a stage of the old plan.
  useEffect(reset, [plan, reset]);

  useEffect(() => {
    const root = diagram.current?.querySelector('svg');
    if (!root || !model || !layout) return;
    // Packets follow the line as drawn, corners included.
    const routes = new Map(
      Object.entries(layout.edges).map(([id, { points }]) => [
        id,
        flattenOutline(
          connectorPath(points, model.edges.find((e) => e.id === id)?.bend ?? connectors),
        ),
      ]),
    );
    const created = new FlowOverlay(root, model, routes, plan, themes[theme].accent, reducedMotion);
    overlay.current = created;
    if (lastFrame.current) created.draw(lastFrame.current);
    return () => {
      created.destroy();
      overlay.current = undefined;
    };
    // `theme` changes before the new SVG arrives; safeSvg is what actually swaps the diagram.
  }, [safeSvg, model, layout, plan, theme, connectors, reducedMotion]);

  // "Play from here" and the command menu. Runs after the reset above, so a new flow is in place.
  const handled = useRef<object | undefined>(undefined);
  useEffect(() => {
    if (!playRequest || handled.current === playRequest) return;
    handled.current = playRequest;
    playback.restart();
  }, [playRequest, playback]);

  // While nodes move, the drawing itself shows them: moved, and without their old connections.
  useLayoutEffect(() => {
    const root = diagram.current;
    if (!root || !model || !carried) return;
    const ids = new Set(carried.ids);
    const groups = groupsWithin(model, carried.ids);
    const joined = new Set(
      model.edges
        .filter((e) => [e.source, e.target].some((id) => ids.has(id) || groups.has(id)))
        .map((e) => e.id),
    );
    const changed: SVGElement[] = [];
    const each = (kind: string, among: ReadonlySet<string>, apply: (el: SVGElement) => void) => {
      for (const el of root.querySelectorAll<SVGElement>(`[data-${kind}-id]`)) {
        if (!among.has(el.getAttribute(`data-${kind}-id`)!)) continue;
        apply(el);
        changed.push(el);
      }
    };
    const move = (el: SVGElement) =>
      el.setAttribute('transform', `translate(${carried.by.x} ${carried.by.y})`);
    each('node', ids, move);
    each('group', groups, move);
    each('edge', joined, (el) => (el.style.visibility = 'hidden'));
    return () => {
      for (const el of changed) {
        el.removeAttribute('transform');
        el.style.removeProperty('visibility');
      }
    };
  }, [carried, model]);

  const nudge = useRef<{ by: Point; timer: ReturnType<typeof setTimeout> } | undefined>(undefined);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key === 'Escape') {
        // First it lets go of what is being dragged.
        if (drag.current?.moved && drag.current.does !== 'pan') {
          drag.current = undefined;
          setMoving(undefined);
          setFrame(undefined);
        } else select(undefined);
        return;
      }
      if (isBusy(e.target) || !model || !layout) return;
      const ids = selectedIds;
      // Buttons, tabs and lists use the space bar and the arrow keys themselves.
      const free = e.target === document.body || viewport.current?.contains(e.target as Node);
      const plain = !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey;
      const command = (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey;
      if (e.key === 'Delete' || e.key === 'Backspace') void removeSelection();
      else if (command && e.key === 'a') selectMany(model.nodes.map((n) => n.id));
      else if (command && e.key === 'd') void duplicate(ids);
      else if (plain && e.key === 'v') setChosen('select');
      else if (plain && e.key === 'h') setChosen('hand');
      else if (free && e.key === ' ') setSpacing(true);
      else {
        const arrow = ARROWS[e.key];
        if (!arrow || !free || ids.length === 0 || !idle || command) return;
        const step = e.shiftKey ? 1 : NUDGE;
        const old = nudge.current;
        clearTimeout(old?.timer);
        const by = {
          x: (old?.by.x ?? 0) + arrow.x * step,
          y: (old?.by.y ?? 0) + arrow.y * step,
        };
        setMoving({ layout, ids, by, guides: [] });
        const timer = setTimeout(() => {
          nudge.current = undefined;
          fitted.current = false;
          void moveNodes(ids, by).then((done) => !done && setMoving(undefined));
        }, NUDGE_DELAY_MS);
        nudge.current = { by, timer };
      }
      e.preventDefault();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === ' ') setSpacing(false);
    };
    // The key may be let go in another window.
    const onBlur = () => setSpacing(false);
    const onCopy = (e: ClipboardEvent) => {
      // Text that someone selected on the page is what they want to copy.
      if (isBusy(e.target) || !(window.getSelection()?.isCollapsed ?? true)) return;
      const text = copyText();
      if (text === undefined) return;
      e.clipboardData?.setData('text/plain', text);
      e.preventDefault();
      if (e.type === 'cut') void removeSelection();
    };
    const onPaste = (e: ClipboardEvent) => {
      const text = e.clipboardData?.getData('text/plain');
      if (isBusy(e.target) || !text) return;
      e.preventDefault();
      void paste(text);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    window.addEventListener('copy', onCopy);
    window.addEventListener('cut', onCopy);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('copy', onCopy);
      window.removeEventListener('cut', onCopy);
      window.removeEventListener('paste', onPaste);
    };
  }, [select, selectMany, selectedIds, model, layout, idle]);

  /** The menu is about what was pressed, so that is selected first. */
  const onContextMenu = (e: MouseEvent<HTMLDivElement>) => {
    // Until the button is let go, this may still turn into moving the view.
    if (drag.current?.right) {
      drag.current.menu = true;
      e.preventDefault();
      return;
    }
    if (rightPanned.current) {
      rightPanned.current = false;
      e.preventDefault();
      return;
    }
    const at = toDiagram(e.clientX, e.clientY);
    setMenuAt(at);
    const nodeId = nodeUnder(e.target);
    if (nodeId !== undefined) {
      if (!selectedIds.includes(nodeId)) select(nodeId);
      return;
    }
    const group = layout && titleAt(layout, at);
    const edge = layout && edgeAt(layout, at, 9 / view.zoom);
    if (group !== undefined && model) selectMany(membersOf(model, group));
    else if (edge !== undefined) selectEdge(edge);
    else select(undefined);
  };

  // Double-click names a node. Selecting it slides the diagram and opens the inspector, so the
  // second click may land on either; it is caught first, and means the node that was clicked.
  useEffect(() => {
    let second = false;
    const onPress = (e: globalThis.MouseEvent) => {
      const first = lastClick.current;
      if (e.type === 'pointerdown') {
        second =
          first.nodeId !== undefined &&
          e.timeStamp - first.at < 450 &&
          Math.hypot(e.clientX - first.x, e.clientY - first.y) < 6;
      }
      if (!second) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.type !== 'click') return;
      second = false;
      lastClick.current = { at: -Infinity, x: 0, y: 0 };
      const node = useEditor.getState().model?.nodes.find((n) => n.id === first.nodeId);
      if (node && !isSymbol(node.shape)) startRename(node.id);
    };
    const events = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'] as const;
    for (const name of events) window.addEventListener(name, onPress, true);
    return () => {
      for (const name of events) window.removeEventListener(name, onPress, true);
    };
  }, [startRename]);

  // Point at a node to see what it touches, or at a kind to see where it is used. Playback has
  // its own highlighting, so tracing waits until that is reset.
  const [hovered, setHovered] = useState<string>();
  const [hoveredTone, setHoveredTone] = useState<Tone>();
  const [pinnedTone, setPinnedTone] = useState<Tone>();
  const tones = useMemo(() => (model ? tonesIn(model) : []), [model]);
  useEffect(() => {
    const root = diagram.current?.querySelector('svg');
    if (!root || !model) return;
    const wanted = hoveredTone ?? pinnedTone;
    const tone = wanted && tones.includes(wanted) ? wanted : undefined;
    const node = hovered && model.nodes.some((n) => n.id === hovered) ? hovered : undefined;
    showTrace(
      root,
      !idle ? undefined : node ? traceNode(model, node) : tone ? traceTone(model, tone) : undefined,
    );
  }, [safeSvg, model, idle, hovered, hoveredTone, pinnedTone, tones]);

  const blank = source.trim() === '';
  const colours = themes[theme];
  const panning = tool === 'hand' || spacing || !idle;

  return (
    <div
      className="relative h-full overflow-hidden"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        setDropAt(toDiagram(e.clientX, e.clientY));
      }}
      onDragLeave={() => setDropAt(undefined)}
      onDrop={onDrop}
    >
      <CanvasMenu
        at={menuAt}
        onFit={() => {
          setGlide(true);
          fit(false);
        }}
      >
        <div
          ref={viewport}
          onContextMenu={onContextMenu}
          onPointerCancel={() => {
            drag.current = undefined;
            setMoving(undefined);
            setFrame(undefined);
          }}
          role="img"
          aria-label="Diagram canvas. Drag a node to move it, drag the background to select an area, hold space and drag to pan, scroll to zoom, click a node to edit it."
          className={`h-full w-full canvas-dots touch-none select-none ${panning ? 'cursor-grab active:cursor-grabbing' : '[&_[data-node-id]]:cursor-move'}`}
          style={{
            backgroundPosition: `${view.x}px ${view.y}px`,
            backgroundSize: `${24 * view.zoom}px ${24 * view.zoom}px`,
          }}
          onPointerLeave={() => setHovered(undefined)}
          onWheel={onWheel}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
        >
          {svg && (
            <div
              className={`absolute left-0 top-0 origin-top-left ${glide ? 'transition-transform duration-300 ease-out-soft' : ''}`}
              style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }}
            >
              <div
                ref={diagram}
                // The page shows through: the diagram's own background is for exported files.
                className={`[&>svg]:overflow-visible ${chart === undefined ? '[&>svg>rect]:hidden' : '[&>svg>.ff-page]:hidden'}`}
                // Renderer output, escaped by construction and sanitised again (src/sanitize.ts).
                dangerouslySetInnerHTML={html}
              />
              {layout && idle && (
                <DiagramTools
                  layout={layout}
                  zoom={view.zoom}
                  dropAt={dropAt}
                  moving={carried}
                  picked={frame?.picked}
                  toDiagram={toDiagram}
                />
              )}
              {frame && (
                <div
                  data-testid="frame"
                  className="pointer-events-none absolute bg-accent-soft"
                  style={{
                    left: Math.min(frame.from.x, frame.to.x),
                    top: Math.min(frame.from.y, frame.to.y),
                    width: Math.abs(frame.from.x - frame.to.x),
                    height: Math.abs(frame.from.y - frame.to.y),
                    boxShadow: `0 0 0 ${1 / view.zoom}px var(--accent)`,
                  }}
                />
              )}
            </div>
          )}
        </div>
      </CanvasMenu>

      {blank && (
        <div className="absolute inset-0 grid place-items-center overflow-auto p-8">
          <div className="max-w-md">
            <h2 className="text-balance font-serif text-[34px] font-medium leading-[1.1] tracking-[-0.025em]">
              Drag in a shape, or type a few words
            </h2>
            <p className="mt-4 text-pretty text-[15px] text-muted">
              Pick shapes and logos from Insert, type{' '}
              <code className="font-mono text-[13px] text-ink">flowchart LR</code> under Source, or
              drop a file anywhere on this page.
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              <button
                type="button"
                className="button button-primary"
                onClick={() => showTab('insert')}
              >
                <Shapes aria-hidden weight="duotone" className="size-4" /> Insert shapes
              </button>
              <button type="button" className="button" onClick={pickFile}>
                <FolderOpen aria-hidden weight="duotone" className="size-4" /> Open a file
              </button>
              {[...EXAMPLES, ...CHARTS].map((x) => (
                <button
                  key={x.id}
                  type="button"
                  className="button"
                  onClick={() => openSource(x.name, x.source)}
                >
                  <Glyph name={x.glyph} /> {x.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {svg && 'tones' in colours && tones.length > 1 && (
        <div
          role="group"
          aria-label="Highlight by kind"
          className="absolute left-4 top-1 hidden flex-wrap gap-1 rounded-full bg-page md:flex"
        >
          {tones.map((tone) => (
            <button
              key={tone}
              type="button"
              aria-pressed={pinnedTone === tone}
              onClick={() => setPinnedTone(pinnedTone === tone ? undefined : tone)}
              onPointerEnter={(e) => e.pointerType === 'mouse' && setHoveredTone(tone)}
              onPointerLeave={() => setHoveredTone(undefined)}
              className="flex h-7 items-center gap-2 rounded-full px-2.5 text-xs text-muted hover:bg-hover hover:text-ink aria-pressed:bg-hover aria-pressed:text-ink"
            >
              <span
                aria-hidden
                className="size-2 rounded-full"
                style={{ background: colours.tones[tone] }}
              />
              {TONE_NAMES[tone]}
            </button>
          ))}
        </div>
      )}

      <Inspector />
      {layout && idle && <EdgeBar />}
      {layout && idle && <SelectionBar />}
      {model && svg && chart === undefined && (
        <FlowBar
          model={model}
          plan={plan}
          playback={playback}
          fromId={fromId}
          onClearFrom={() => setFlowFrom(undefined)}
        />
      )}
      {layout && <Minimap layout={layout} view={view} viewport={box} onCentre={centreOn} />}

      <div
        role="group"
        aria-label="Tools"
        hidden={!svg}
        className={`floating absolute bottom-[70px] left-3 h-10 items-center rounded-full px-1 lg:bottom-4 lg:left-4 lg:flex ${selectedIds.length > 1 || selectedEdgeId !== undefined ? 'hidden' : 'flex'}`}
      >
        <IconButton
          side="top"
          label="Select: drag to select an area"
          shortcut="V"
          aria-pressed={tool === 'select'}
          className="rounded-full aria-pressed:bg-hover aria-pressed:text-accent"
          onClick={() => setChosen('select')}
        >
          <Cursor aria-hidden weight="duotone" />
        </IconButton>
        <IconButton
          side="top"
          label="Hand: drag to move the view"
          shortcut="H"
          aria-pressed={tool === 'hand'}
          className="rounded-full aria-pressed:bg-hover aria-pressed:text-accent"
          onClick={() => setChosen('hand')}
        >
          <Hand aria-hidden weight="duotone" />
        </IconButton>
      </div>

      <div
        role="group"
        aria-label="Zoom"
        hidden={!svg}
        className="floating absolute bottom-4 right-4 hidden h-10 items-center rounded-full px-1 lg:flex"
      >
        {layout?.origin && (
          <IconButton
            side="top"
            label="Tidy up: arrange everything again"
            className="rounded-full"
            onClick={() => void tidyUp()}
          >
            <MagicWand aria-hidden weight="duotone" className="text-accent" />
          </IconButton>
        )}
        <IconButton
          side="top"
          label="Zoom out"
          className="rounded-full"
          onClick={() => zoomBy(1 / 1.2)}
        >
          <Minus aria-hidden />
        </IconButton>
        <span className="min-w-10 text-center text-xs tabular-nums text-muted">
          {Math.round(view.zoom * 100)}%
        </span>
        <IconButton side="top" label="Zoom in" className="rounded-full" onClick={() => zoomBy(1.2)}>
          <Plus aria-hidden />
        </IconButton>
        <IconButton
          side="top"
          label="Fit diagram to view"
          className="rounded-full"
          onClick={() => {
            setGlide(true);
            fit(false);
          }}
        >
          <CornersOut aria-hidden />
        </IconButton>
      </div>
    </div>
  );
}
