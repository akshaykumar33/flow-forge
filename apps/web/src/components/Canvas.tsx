'use client';

import { Maximize, Minus, Plus } from 'lucide-react';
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
const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

/**
 * Shows the renderer's own SVG (ADR-0008), so what you see is what you export. The SVG is escaped
 * by construction and sanitised again before insertion; interaction is added around it.
 */
export function Canvas() {
  const { svg, model, layout, theme, selectedId, select, reveal } = useEditor();
  const safeSvg = useMemo(() => (svg ? sanitizeSvg(svg) : ''), [svg]);
  // One object per diagram: React would re-insert the markup, and drop the flow overlay, whenever
  // this object's identity changed.
  const html = useMemo(() => ({ __html: safeSvg }), [safeSvg]);
  const viewport = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ x: 0, y: 0, zoom: 1 });
  const [box, setBox] = useState({ width: 0, height: 0 });
  // The node under the pointer is read at press time: pointer capture retargets later events.
  const drag = useRef<{ x: number; y: number; moved: boolean; nodeId?: string } | undefined>(
    undefined,
  );

  const width = layout?.width;
  const height = layout?.height;
  const fit = useCallback(() => {
    const box = viewport.current?.getBoundingClientRect();
    if (!box || !width || !height) return;
    const zoom = clampZoom(Math.min((box.width - 48) / width, (box.height - 48) / height, 1.5));
    setView({
      zoom,
      x: (box.width - width * zoom) / 2,
      y: (box.height - height * zoom) / 2,
    });
  }, [width, height]);

  // Re-fit when the diagram's size changes, not on every edit that keeps the same layout size.
  useEffect(fit, [fit]);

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
    setView((v) => ({ ...v, x: box.width / 2 - x * v.zoom, y: box.height / 2 - y * v.zoom }));
  }, []);

  // Bring a node chosen in the outline into view, but leave the canvas still if it already is.
  useEffect(() => {
    const { layout } = useEditor.getState();
    const node = reveal && layout?.nodes[reveal.id];
    const box = viewport.current?.getBoundingClientRect();
    if (!node || !box) return;
    setView((v) => {
      const left = v.x + node.x * v.zoom;
      const top = v.y + node.y * v.zoom;
      const visible =
        left >= 0 &&
        top >= 0 &&
        left + node.width * v.zoom <= box.width &&
        top + node.height * v.zoom <= box.height;
      if (visible) return v;
      return {
        ...v,
        x: box.width / 2 - (node.x + node.width / 2) * v.zoom,
        y: box.height / 2 - (node.y + node.height / 2) * v.zoom,
      };
    });
  }, [reveal]);

  const zoomBy = (factor: number, cx?: number, cy?: number) => {
    const box = viewport.current?.getBoundingClientRect();
    if (!box) return;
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

  const [from, setFrom] = useState<string>();
  const fromId = model?.nodes.some((n) => n.id === from) ? from : undefined;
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

  const selectedCss = selectedId
    ? `[data-node-id="${CSS.escape(selectedId)}"] > :is(rect, circle, polygon, path) { stroke: var(--accent); stroke-width: 3px; }`
    : '';

  return (
    <div className="relative min-w-0 flex-1 overflow-hidden">
      <div
        ref={viewport}
        role="img"
        aria-label="Diagram canvas. Drag to pan, scroll to zoom, click a node to inspect it."
        className="canvas-grid h-full w-full cursor-grab touch-none select-none active:cursor-grabbing"
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
      >
        <style>{selectedCss}</style>
        {svg ? (
          <div
            ref={diagram}
            className="absolute left-0 top-0 origin-top-left [&_[data-node-id]]:cursor-pointer"
            style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }}
            // Renderer output, escaped by construction and sanitised again (src/sanitize.ts).
            dangerouslySetInnerHTML={html}
          />
        ) : (
          <p className="absolute inset-0 grid place-items-center text-sm text-muted">
            Your diagram appears here.
          </p>
        )}
      </div>

      {model && svg && (
        <FlowBar
          model={model}
          plan={plan}
          playback={playback}
          fromId={fromId}
          selectedId={selectedId}
          onFrom={setFrom}
        />
      )}
      {layout && <Minimap layout={layout} view={view} viewport={box} onCentre={centreOn} />}

      <div className="absolute bottom-3 right-3 flex items-center rounded-md border border-line bg-panel">
        <button
          type="button"
          aria-label="Zoom out"
          className="size-8 grid place-items-center"
          onClick={() => zoomBy(1 / 1.2)}
        >
          <Minus aria-hidden className="size-4" />
        </button>
        <span className="min-w-12 text-center font-mono text-xs" aria-live="polite">
          {Math.round(view.zoom * 100)}%
        </span>
        <button
          type="button"
          aria-label="Zoom in"
          className="size-8 grid place-items-center"
          onClick={() => zoomBy(1.2)}
        >
          <Plus aria-hidden className="size-4" />
        </button>
        <button
          type="button"
          aria-label="Fit diagram to view"
          className="size-8 grid place-items-center border-l border-line"
          onClick={fit}
        >
          <Maximize aria-hidden className="size-4" />
        </button>
      </div>
    </div>
  );
}
