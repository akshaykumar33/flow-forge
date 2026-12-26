'use client';

import { CornersOut, FolderOpen, Minus, Plus, Shapes } from '@phosphor-icons/react';
import { pickFile } from '../actions';
import { EXAMPLES } from '../examples';
import { IconButton } from '../ui/IconButton';
import { Inspector } from './Inspector';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type PointerEvent,
  type WheelEvent,
} from 'react';
import { isSymbol } from '@flowforge/core';
import { flattenOutline, type Point } from '@flowforge/layout';
import { connectorPath, themes, type Tone } from '@flowforge/renderer';
import { planFlow, type PlaybackState } from '@flowforge/simulator';
import { FlowBar } from '../flow/FlowBar';
import { FlowOverlay } from '../flow/overlay';
import { usePlayback, useReducedMotion } from '../flow/usePlayback';
import { sanitizeSvg } from '../sanitize';
import { useEditor } from '../store';
import { Glyph } from '../ui/Glyph';
import { showTrace, TONE_NAMES, tonesIn, traceNode, traceTone } from '../trace';
import { DiagramTools, EdgeBar, edgeAt, hit, DROP_REACH } from './CanvasTools';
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
const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

/**
 * Shows the renderer's own SVG (ADR-0008), so what you see is what you export. The SVG is escaped
 * by construction and sanitised again before insertion; interaction is added around it.
 */
export function Canvas() {
  const { source, svg, movingSvg, moving, look, model, layout, theme, selectedId, select, reveal } =
    useEditor();
  const { selectEdge, startRename, showTab } = useEditor();
  const { flowFrom, setFlowFrom, playRequest, openSource } = useEditor();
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
  const drag = useRef<{ x: number; y: number; moved: boolean; nodeId?: string } | undefined>(
    undefined,
  );

  const lastClick = useRef<{ at: number; x: number; y: number; nodeId?: string }>({
    at: -Infinity,
    x: 0,
    y: 0,
  });

  const width = layout?.width;
  const height = layout?.height;
  const inspecting = selectedId !== undefined;
  /** True until the user pans or zooms: then the view is theirs, and is only nudged. */
  const fitted = useRef(true);
  const fit = useCallback(
    (automatic: boolean) => {
      const box = viewport.current?.getBoundingClientRect();
      if (!box || !width || !height) return;
      const wide = box.width >= NARROW;
      const margin = wide ? MARGIN.x : 16;
      const free = {
        width: box.width - 2 * margin - (wide && inspecting ? INSPECTOR - margin : 0),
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
    [width, height, inspecting],
  );

  // Re-fit when the diagram's size, the canvas or the inspector changes, never while the user has
  // their own view. Not on every edit, because most edits keep the same layout size.
  const shown = useRef('');
  useEffect(() => {
    const diagram = `${width}x${height}`;
    const changed = shown.current !== diagram;
    shown.current = diagram;
    if (!changed && !fitted.current) return;
    setGlide(!changed);
    fit(true);
  }, [fit, width, height, box]);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setBox({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(viewport.current!);
    return () => observer.disconnect();
  }, []);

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
    const node = selectedId && useEditor.getState().layout?.nodes[selectedId];
    const box = viewport.current?.getBoundingClientRect();
    if (!node || !box) return;
    if (fitted.current && box.width >= NARROW) return;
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
  }, [selectedId, reveal]);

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
    void place(item, {
      ...over,
      edgeId: over.nodeId === undefined ? edgeAt(layout, at, DROP_REACH / view.zoom) : undefined,
    });
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    const nodeId = (e.target as Element).closest('[data-node-id]')?.getAttribute('data-node-id');
    drag.current = { x: e.clientX, y: e.clientY, moved: false, ...(nodeId && { nodeId }) };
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
    setGlide(false);
    fitted.current = false;
    d.x = e.clientX;
    d.y = e.clientY;
    setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const press = drag.current;
    drag.current = undefined;
    // A click, not a pan: select the node that was pressed, or clear the selection.
    if (!press || press.moved) return;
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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key === 'Escape') select(undefined);
      // Only from the canvas: a focused button or field has its own use for these keys.
      const free = e.target === document.body || viewport.current?.contains(e.target as Node);
      if (free && (e.key === 'Delete' || e.key === 'Backspace')) void removeSelection();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [select]);

  // Double-click names a node. Selecting it slides the diagram and opens the inspector, so the
  // second click may land on either; it is caught first, and means the node that was clicked.
  useEffect(() => {
    let second = false;
    const onPress = (e: MouseEvent) => {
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
  const idle = playback.state.stage < 0;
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
  const selected = selectedId ? layout?.nodes[selectedId] : undefined;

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
      <div
        ref={viewport}
        role="img"
        aria-label="Diagram canvas. Drag to pan, scroll to zoom, click a node to edit it."
        className="h-full w-full canvas-dots cursor-grab touch-none select-none active:cursor-grabbing"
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
              className="[&>svg>rect]:hidden [&_[data-node-id]]:cursor-pointer"
              // Renderer output, escaped by construction and sanitised again (src/sanitize.ts).
              dangerouslySetInnerHTML={html}
            />
            {/* An offset ring, so a selected node never looks like one the flow has reached. */}
            {selected && (
              <div
                data-testid="selection"
                className="pointer-events-none absolute rounded-[11px]"
                style={{
                  left: selected.x - 5,
                  top: selected.y - 5,
                  width: selected.width + 10,
                  height: selected.height + 10,
                  boxShadow: `0 0 0 2px ${colours.accent}`,
                }}
              />
            )}
            {layout && idle && (
              <DiagramTools
                layout={layout}
                zoom={view.zoom}
                dropAt={dropAt}
                toDiagram={toDiagram}
              />
            )}
          </div>
        )}
      </div>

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
              {EXAMPLES.map((x) => (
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
      {model && svg && (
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
        aria-label="Zoom"
        hidden={!svg}
        className="floating absolute bottom-4 right-4 hidden h-10 items-center rounded-full px-1 lg:flex"
      >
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
