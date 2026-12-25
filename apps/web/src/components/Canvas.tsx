'use client';

import { Maximize, Minus, Plus } from 'lucide-react';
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
  type PointerEvent,
  type WheelEvent,
} from 'react';
import { themes } from '@flowforge/renderer';
import { planFlow, type PlaybackState } from '@flowforge/simulator';
import { FlowBar } from '../flow/FlowBar';
import { FlowOverlay } from '../flow/overlay';
import { usePlayback, useReducedMotion } from '../flow/usePlayback';
import { sanitizeSvg } from '../sanitize';
import { useEditor } from '../store';
import { Minimap } from './Minimap';

const MIN_ZOOM = 0.2;
const MAX_ZOOM = 4;
/** Space the floating controls need, so a fitted diagram never starts underneath them. */
const MARGIN = { x: 40, top: 16, bottom: 116 };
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
  const { source, svg, model, layout, theme, selectedId, select, reveal } = useEditor();
  const { flowFrom, setFlowFrom, playRequest, openSource } = useEditor();
  const safeSvg = useMemo(() => (svg ? sanitizeSvg(svg) : ''), [svg]);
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

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    const nodeId = (e.target as Element).closest('[data-node-id]')?.getAttribute('data-node-id');
    drag.current = { x: e.clientX, y: e.clientY, moved: false, ...(nodeId && { nodeId }) };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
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
  const onPointerUp = () => {
    const press = drag.current;
    drag.current = undefined;
    // A click, not a pan: select the node that was pressed, or clear the selection.
    if (press && !press.moved) select(press.nodeId);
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
    const created = new FlowOverlay(root, model, layout, plan, themes[theme].accent, reducedMotion);
    overlay.current = created;
    if (lastFrame.current) created.draw(lastFrame.current);
    return () => {
      created.destroy();
      overlay.current = undefined;
    };
    // `theme` changes before the new SVG arrives; safeSvg is what actually swaps the diagram.
  }, [safeSvg, model, layout, plan, theme, reducedMotion]);

  // "Play from here" and the command menu. Runs after the reset above, so a new flow is in place.
  const handled = useRef<object | undefined>(undefined);
  useEffect(() => {
    if (!playRequest || handled.current === playRequest) return;
    handled.current = playRequest;
    playback.restart();
  }, [playRequest, playback]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) select(undefined);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [select]);

  const blank = source.trim() === '';
  const colours = themes[theme];
  const selected = selectedId ? layout?.nodes[selectedId] : undefined;

  return (
    <div className="relative h-full overflow-hidden">
      <div
        ref={viewport}
        role="img"
        aria-label="Diagram canvas. Drag to pan, scroll to zoom, click a node to inspect it."
        className="h-full w-full cursor-grab touch-none select-none active:cursor-grabbing"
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
              className="[&_[data-node-id]]:cursor-pointer"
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
          </div>
        )}
      </div>

      {blank && (
        <div className="absolute inset-0 grid place-items-center overflow-auto p-8">
          <div className="max-w-md">
            <h2 className="text-balance font-serif text-2xl font-medium tracking-[-0.015em]">
              Start with a few words of Mermaid
            </h2>
            <p className="mt-2 text-pretty text-[15px] text-muted">
              Type <code className="font-mono text-[13px] text-ink">flowchart LR</code> in the
              source panel, drop a file anywhere on this page, or begin from an example.
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              <button type="button" className="button button-primary" onClick={pickFile}>
                Open a file
              </button>
              {EXAMPLES.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  className="button"
                  onClick={() => openSource(x.name, x.source)}
                >
                  {x.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <Inspector />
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
          <Maximize aria-hidden className="!size-3.5" />
        </IconButton>
      </div>
    </div>
  );
}
