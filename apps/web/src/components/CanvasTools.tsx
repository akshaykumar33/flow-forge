'use client';

import { isSymbol, type Bend, type GraphEdge, type LineMotion } from '@flowforge/core';
import {
  flattenOutline,
  routeEdges,
  type Box,
  type LayoutResult,
  type Point,
} from '@flowforge/layout';
import { connectorPath } from '@flowforge/renderer';
import { Trash } from '@phosphor-icons/react';
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { change, getDragged, insert, removeSelection, STEP } from '../editing';
import { resizeNode } from '../arrange';
import { pathData } from '../flow/geometry';
import { edgeAt, hit } from '../hit';
import { groupsWithin, moveBy, regrouped, type Guide } from '../placing';
import { LINE_MOTION_NAMES, sourceLabel } from '../shapes';
import { useEditor } from '../store';
import { IconButton } from '../ui/IconButton';
import { Select } from '../ui/Select';

/** How near a connection a library item must be dropped to land on it, in screen pixels. */
export const DROP_REACH = 16;

function Ring({ box, radius = 11 }: { box: Box; radius?: number }) {
  return (
    <div
      data-testid="drop-target"
      className="pointer-events-none absolute bg-accent-soft"
      style={{
        left: box.x - 5,
        top: box.y - 5,
        width: box.width + 10,
        height: box.height + 10,
        borderRadius: radius,
        boxShadow: '0 0 0 2px var(--accent)',
      }}
    />
  );
}

const SIDES = [
  [0.5, 0],
  [1, 0.5],
  [0.5, 1],
  [0, 0.5],
] as const;

/** Nodes on their way to another place. The source changes when they are dropped. */
export interface Moving {
  /** The drawing they are being moved in. */
  layout: LayoutResult;
  ids: readonly string[];
  by: Point;
  guides: readonly Guide[];
}

const CORNERS = [
  [0, 0, 'nwse-resize'],
  [1, 0, 'nesw-resize'],
  [1, 1, 'nwse-resize'],
  [0, 1, 'nesw-resize'],
] as const;

interface Props {
  layout: LayoutResult;
  zoom: number;
  /** While an item from the library is held over the canvas. */
  dropAt?: Point | undefined;
  moving?: Moving | undefined;
  /** What a frame being drawn would leave selected. */
  picked?: readonly string[] | undefined;
  toDiagram(clientX: number, clientY: number): Point;
}

/** Tools that move and scale with the diagram: connection handles, drop targets, label typing. */
export function DiagramTools({ layout, zoom, dropAt, moving, picked, toDiagram }: Props) {
  const { model, selectedIds, selectedId, selectedEdgeId, renamingId, look, startRename } =
    useEditor();
  const [link, setLink] = useState<{ from: string; to: Point; moved: boolean }>();
  const start = useRef({ x: 0, y: 0 });
  const [sizing, setSizing] = useState<{ id: string; from: Box; box: Box }>();

  const moved = useMemo(
    () => (moving ? moveBy(layout, moving.ids, moving.by) : undefined),
    [layout, moving],
  );
  // The connections of what is moving, drawn again for where it is now.
  const live = useMemo(() => {
    if (!moved || !model) return [];
    const whole = groupsWithin(model, Object.keys(moved));
    const touches = (id: string) => id in moved || whole.has(id);
    const boxes = new Map<string, Box>(Object.entries({ ...layout.groups, ...layout.nodes }));
    for (const id of whole) {
      const group = boxes.get(id)!;
      boxes.set(id, { ...group, x: group.x + moving!.by.x, y: group.y + moving!.by.y });
    }
    for (const [id, box] of Object.entries(moved)) boxes.set(id, box);
    const edges = model.edges.filter((e) => touches(e.source) || touches(e.target));
    const routes = routeEdges(edges, boxes, {
      direction: model.direction,
      obstacles: model.nodes.map((n) => n.id),
      careful: false,
    });
    return edges.flatMap((e) => {
      const points = routes.get(e.id)?.points;
      return points && e.stroke !== 'invisible'
        ? [
            {
              id: e.id,
              d: pathData(flattenOutline(connectorPath(points, e.bend ?? look.connectors))),
            },
          ]
        : [];
    });
  }, [moved, moving, model, layout, look.connectors]);
  /** The group that a drop now would put the moving nodes in. */
  const joining = useMemo(() => {
    if (!moved || !model) return undefined;
    const to = [...regrouped(model, layout, moved).values()].find((id) => id !== undefined);
    return to === undefined ? undefined : layout.groups[to];
  }, [moved, model, layout]);

  // Escape drops a half-drawn connection without also clearing the selection.
  useEffect(() => {
    if (!link) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      setLink(undefined);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [link]);

  const box = selectedId === undefined ? undefined : layout.nodes[selectedId];
  const at = link?.moved ? link.to : dropAt;
  const over = at && hit(layout, at);
  // Lines and their motions can land on a connection as well.
  const overEdge =
    dropAt && over?.nodeId === undefined && getDragged()?.type.startsWith('line')
      ? edgeAt(layout, dropAt, DROP_REACH / zoom)
      : undefined;
  const target =
    overEdge === undefined &&
    (over?.nodeId !== undefined
      ? over.nodeId !== link?.from && layout.nodes[over.nodeId]
      : over?.groupId !== undefined && layout.groups[over.groupId]);

  const begin = (e: PointerEvent<HTMLElement>, from: string) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = { x: e.clientX, y: e.clientY };
    setLink({ from, to: toDiagram(e.clientX, e.clientY), moved: false });
  };
  const move = (e: PointerEvent<HTMLElement>) => {
    e.stopPropagation();
    if (!link) return;
    const far = Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 4;
    setLink({ ...link, to: toDiagram(e.clientX, e.clientY), moved: link.moved || far });
  };
  const finish = (e: PointerEvent<HTMLElement>) => {
    e.stopPropagation();
    if (!link) return;
    setLink(undefined);
    const { from } = link;
    if (!link.moved) {
      const groupId = model?.nodes.find((n) => n.id === from)?.groupId;
      return void insert(STEP, { from, groupId }, true);
    }
    const { nodeId, groupId } = hit(layout, link.to);
    if (nodeId === undefined) return void insert(STEP, { from, groupId, at: link.to }, true);
    if (nodeId !== from) void change({ type: 'connect', source: from, target: nodeId });
  };

  const beginSize = (e: PointerEvent<HTMLElement>, id: string, from: Box) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = { x: e.clientX, y: e.clientY };
    setSizing({ id, from, box: from });
  };
  /** The corner under the pointer moves and the opposite one stays. */
  const size = (e: PointerEvent<HTMLElement>, right: number, down: number) => {
    e.stopPropagation();
    if (!sizing) return;
    const { from } = sizing;
    const dx = (e.clientX - start.current.x) / zoom;
    const dy = (e.clientY - start.current.y) / zoom;
    const width = Math.max(32, from.width + (right ? dx : -dx));
    const height = Math.max(24, from.height + (down ? dy : -dy));
    const box = {
      x: right ? from.x : from.x + from.width - width,
      y: down ? from.y : from.y + from.height - height,
      width,
      height,
    };
    setSizing({ ...sizing, box });
  };
  const finishSize = (e: PointerEvent<HTMLElement>) => {
    e.stopPropagation();
    if (!sizing) return;
    setSizing(undefined);
    const { id, from, box } = sizing;
    if (box.width !== from.width || box.height !== from.height) void resizeNode(id, box);
  };

  const origin = link && layout.nodes[link.from];
  const edgeId = overEdge ?? selectedEdgeId;
  const edge = edgeId === undefined ? undefined : layout.edges[edgeId];
  const bend = model?.edges.find((e) => e.id === edgeId)?.bend ?? look.connectors;
  const renaming = model?.nodes.find((n) => n.id === renamingId);
  const renamingBox = renaming && layout.nodes[renaming.id];

  return (
    <>
      {target && <Ring box={target} />}
      {joining && <Ring box={joining} />}
      {/* An offset ring, so a selected node never looks like one the flow has reached. */}
      {(moving?.ids ?? picked ?? selectedIds).map((id) => {
        const at = (sizing?.id === id && sizing.box) || moved?.[id] || layout.nodes[id];
        return (
          at && (
            <div
              key={id}
              data-testid="selection"
              className="pointer-events-none absolute rounded-[11px]"
              style={{
                left: at.x - 5,
                top: at.y - 5,
                width: at.width + 10,
                height: at.height + 10,
                boxShadow: '0 0 0 2px var(--accent)',
              }}
            />
          )
        );
      })}
      <svg
        aria-hidden
        className="pointer-events-none absolute left-0 top-0 overflow-visible"
        width={layout.width}
        height={layout.height}
      >
        {live.map(({ id, d }) => (
          <path
            key={id}
            data-testid="moving-edge"
            d={d}
            fill="none"
            stroke="var(--muted)"
            strokeWidth={1.5}
          />
        ))}
        {moving?.guides.map(({ axis, at, from, to }) => (
          <line
            key={axis}
            data-testid="guide"
            {...(axis === 'x'
              ? { x1: at, x2: at, y1: from - 16, y2: to + 16 }
              : { y1: at, y2: at, x1: from - 16, x2: to + 16 })}
            stroke="var(--accent)"
            strokeWidth={1 / zoom}
          />
        ))}
        {edge && (
          <path
            data-testid="selected-edge"
            d={pathData(flattenOutline(connectorPath(edge.points, bend)))}
            fill="none"
            stroke="var(--accent)"
            strokeOpacity={0.45}
            strokeWidth={7}
            strokeLinecap="round"
          />
        )}
        {link?.moved && origin && (
          <g stroke="var(--accent)" fill="var(--accent)">
            <line
              x1={origin.x + origin.width / 2}
              y1={origin.y + origin.height / 2}
              x2={link.to.x}
              y2={link.to.y}
              strokeWidth={2 / zoom}
              strokeDasharray={`${6 / zoom} ${5 / zoom}`}
            />
            <circle cx={link.to.x} cy={link.to.y} r={5 / zoom} />
          </g>
        )}
      </svg>
      {box &&
        selectedId !== undefined &&
        renamingId === undefined &&
        !moving &&
        !link &&
        !isSymbol(model?.nodes.find((n) => n.id === selectedId)?.shape ?? 'rectangle') &&
        CORNERS.map(([right, down, cursor]) => {
          const at = sizing?.box ?? box;
          return (
            <span
              key={`${right}${down}`}
              data-testid="resize-handle"
              title="Drag to resize"
              className="absolute grid size-5 touch-none place-items-center"
              style={{
                left: at.x + at.width * right + (right - 0.5) * 10,
                top: at.y + at.height * down + (down - 0.5) * 10,
                cursor,
                transform: `translate(-50%, -50%) scale(${1 / zoom})`,
              }}
              onPointerDown={(e) => beginSize(e, selectedId, box)}
              onPointerMove={(e) => size(e, right, down)}
              onPointerUp={finishSize}
              onPointerCancel={() => setSizing(undefined)}
            >
              <span className="size-2 rounded-[2px] bg-raised shadow-[0_0_0_1.5px_var(--accent)]" />
            </span>
          );
        })}
      {box &&
        selectedId !== undefined &&
        renamingId === undefined &&
        !moving &&
        !sizing &&
        SIDES.map(([sx, sy], i) => (
          // The inspector's "Connect to" does the same from the keyboard.
          <span
            key={i}
            data-testid="connect-handle"
            title="Drag to connect, or click to add the next step"
            className="group absolute grid size-6 cursor-crosshair touch-none place-items-center"
            style={{
              left: box.x + box.width * sx + (sx - 0.5) * 26,
              top: box.y + box.height * sy + (sy - 0.5) * 26,
              transform: `translate(-50%, -50%) scale(${1 / zoom})`,
            }}
            onPointerDown={(e) => begin(e, selectedId)}
            onPointerMove={move}
            onPointerUp={finish}
            onPointerCancel={() => setLink(undefined)}
          >
            <span className="size-2.5 rounded-full bg-raised shadow-[0_0_0_2px_var(--accent)] transition-transform group-hover:scale-150 group-hover:bg-accent" />
          </span>
        ))}
      {renaming && renamingBox && (
        <LabelBox
          key={renaming.id}
          box={renamingBox}
          label={sourceLabel(renaming)}
          onDone={(label) => {
            startRename(undefined);
            if (label !== undefined) void change({ type: 'set-node', id: renaming.id, label });
          }}
        />
      )}
    </>
  );
}

/** Types over a node's label. Enter or clicking away saves, Escape does not. */
function LabelBox({
  box,
  label,
  onDone,
}: {
  box: LayoutResult['nodes'][string];
  label: string;
  onDone: (label: string | undefined) => void;
}) {
  const done = useRef(false);
  const finish = (value: string | undefined) => {
    if (done.current) return;
    done.current = true;
    const text = value?.trim();
    onDone(text && text !== label ? text : undefined);
  };
  const width = Math.max(box.width, 150);
  return (
    <textarea
      aria-label="Label"
      autoFocus
      rows={Math.max(1, label.split('\n').length)}
      defaultValue={label}
      onFocus={(e) => e.currentTarget.select()}
      onBlur={(e) => finish(e.currentTarget.value)}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.shiftKey) finish(e.currentTarget.value);
        else if (e.key === 'Escape') finish(undefined);
        else return;
        e.preventDefault();
      }}
      className="absolute resize-none rounded-lg bg-raised px-2 py-1.5 text-center text-sm font-medium text-ink shadow-[0_0_0_2px_var(--accent)] outline-none"
      style={{
        left: box.x + (box.width - width) / 2,
        top: box.y + box.height / 2,
        width,
        transform: 'translateY(-50%)',
      }}
    />
  );
}

const LINES: { value: GraphEdge['stroke']; name: string }[] = [
  { value: 'solid', name: 'Solid' },
  { value: 'dotted', name: 'Dashed' },
  { value: 'thick', name: 'Thick' },
  { value: 'invisible', name: 'Hidden' },
];
const ENDS = [
  { value: 'none arrow', name: 'One arrow' },
  { value: 'arrow arrow', name: 'Both ends' },
  { value: 'none none', name: 'No arrow' },
  { value: 'none circle', name: 'Dot' },
  { value: 'circle circle', name: 'Two dots' },
  { value: 'none cross', name: 'Cross' },
  { value: 'cross cross', name: 'Two crosses' },
];
const BENDS: { value: Bend | 'auto'; name: string }[] = [
  { value: 'auto', name: 'As theme' },
  { value: 'sharp', name: 'Sharp' },
  { value: 'rounded', name: 'Rounded' },
  { value: 'curved', name: 'Curved' },
];
const MOTIONS = [
  { value: 'none', name: 'Still' },
  ...Object.entries(LINE_MOTION_NAMES).map(([value, name]) => ({ value, name })),
];

/** For the selected connection. Sits above the player, where a fitted diagram leaves room. */
export function EdgeBar() {
  const id = useEditor((s) => s.selectedEdgeId);
  const edge = useEditor((s) => s.model?.edges.find((e) => e.id === id));
  if (!edge) return null;
  const save = (label: string) => {
    if (label.trim() !== edge.label)
      void change({ type: 'set-edge', id: edge.id, label: label.trim() });
  };
  return (
    <div
      role="group"
      aria-label="Connection"
      className="floating absolute bottom-[70px] left-1/2 z-10 grid w-[min(640px,calc(100%-24px))] -translate-x-1/2 grid-cols-[1fr_1fr_1fr_auto] lg:grid-cols-[1fr_92px_108px_104px_120px_auto] items-center gap-1.5 rounded-xl p-1.5"
    >
      <input
        key={`${edge.id} ${edge.label}`}
        aria-label="Connection label"
        placeholder="Label"
        className="field col-span-3 min-w-0 lg:col-span-1"
        defaultValue={edge.label}
        onBlur={(e) => save(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && save(e.currentTarget.value)}
      />
      <Select
        label="Line"
        value={edge.stroke}
        options={LINES}
        onChange={(stroke) =>
          void change({ type: 'set-edge', id: edge.id, stroke: stroke as GraphEdge['stroke'] })
        }
      />
      <Select
        label="Ends"
        value={`${edge.arrowStart} ${edge.arrowEnd}`}
        placeholder="Mixed"
        options={ENDS}
        onChange={(value) => {
          const [arrowStart, arrowEnd] = value.split(' ') as [
            GraphEdge['arrowStart'],
            GraphEdge['arrowEnd'],
          ];
          void change({ type: 'set-edge', id: edge.id, arrowStart, arrowEnd });
        }}
      />
      <Select
        label="Corners"
        value={edge.bend ?? 'auto'}
        options={BENDS}
        onChange={(bend) =>
          void change({ type: 'set-edge', id: edge.id, bend: bend as Bend | 'auto' })
        }
      />
      <Select
        label="Motion"
        value={edge.motion ?? 'none'}
        options={MOTIONS}
        onChange={(motion) =>
          void change({ type: 'set-edge', id: edge.id, motion: motion as LineMotion | 'none' })
        }
      />
      <IconButton label="Delete connection" onClick={() => void removeSelection()}>
        <Trash aria-hidden weight="duotone" />
      </IconButton>
    </div>
  );
}
