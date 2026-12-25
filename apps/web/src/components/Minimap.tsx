'use client';

import type { LayoutResult } from '@flowforge/layout';
import type { PointerEvent } from 'react';

const MAX_WIDTH = 176;
const MAX_HEIGHT = 112;

interface Props {
  layout: LayoutResult;
  view: { x: number; y: number; zoom: number };
  viewport: { width: number; height: number };
  /** Centre the canvas on a point in diagram coordinates. */
  onCentre(x: number, y: number): void;
}

/**
 * Overview of a diagram too large for the viewport. A pointer convenience only: the outline does
 * the same job for keyboard and screen reader users, so this is hidden from them.
 */
export function Minimap({ layout, view, viewport, onCentre }: Props) {
  const left = -view.x / view.zoom;
  const top = -view.y / view.zoom;
  const width = viewport.width / view.zoom;
  const height = viewport.height / view.zoom;
  const allVisible =
    left <= 0 && top <= 0 && left + width >= layout.width && top + height >= layout.height;
  if (allVisible || layout.width === 0 || layout.height === 0) return null;

  const scale = Math.min(MAX_WIDTH / layout.width, MAX_HEIGHT / layout.height);
  const centre = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    onCentre((e.clientX - box.left) / scale, (e.clientY - box.top) / scale);
  };

  return (
    <div className="floating absolute bottom-16 right-4 hidden rounded-xl p-2 md:block">
      <svg
        aria-hidden
        data-testid="minimap"
        width={layout.width * scale}
        height={layout.height * scale}
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        className="block cursor-pointer touch-none overflow-hidden"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          centre(e);
        }}
        onPointerMove={(e) => e.buttons === 1 && centre(e)}
      >
        {Object.entries(layout.groups).map(([id, b]) => (
          <rect
            key={id}
            x={b.x}
            y={b.y}
            width={b.width}
            height={b.height}
            fill="var(--muted)"
            fillOpacity={0.12}
          />
        ))}
        {Object.entries(layout.nodes).map(([id, b]) => (
          <rect
            key={id}
            x={b.x}
            y={b.y}
            width={b.width}
            height={b.height}
            fill="var(--muted)"
            fillOpacity={0.6}
          />
        ))}
        <rect
          x={left}
          y={top}
          width={width}
          height={height}
          fill="var(--accent)"
          fillOpacity={0.12}
          stroke="var(--accent)"
          strokeWidth={1.5}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>
  );
}
