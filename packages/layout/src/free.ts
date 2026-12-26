import type { Direction, GraphEdge, GraphModel } from '@flowforge/core';
import { overlaps } from './readability.js';
import { routeEdges, type Route } from './route.js';
import type { Box, Point } from './types.js';

interface Size {
  width: number;
  height: number;
}

export interface FreeInput {
  model: GraphModel;
  nodeSizes: ReadonlyMap<string, Size>;
  /** Least size of each group, for its title. */
  groupSizes: ReadonlyMap<string, Size>;
  /** Room between a group's frame and what is in it. */
  padding: { side: number; top: ReadonlyMap<string, number> };
  labelSizes: ReadonlyMap<string, Size>;
  nodeSpacing: number;
  layerSpacing: number;
}

export interface FreeOutput extends Size {
  /** Where the corner of the drawing is, in the coordinates that positions are written in. */
  origin: Point;
  boxes: Map<string, Box>;
  routes: Map<string, Route>;
}

const MARGIN = 24;

export const isPlaced = (model: GraphModel) => model.nodes.some((n) => n.position !== undefined);

/**
 * Lays out a diagram whose nodes were put somewhere by hand. Those stay exactly where they are;
 * nodes without a position go next to what they are connected to. Nothing else moves.
 */
export function layoutFree(input: FreeInput): FreeOutput {
  const boxes = placeNodes(input);
  for (const [id, box] of groupFrames(input, boxes)) boxes.set(id, box);

  const { edges, direction, nodes } = input.model;
  const routes = routeEdges(edges, boxes, {
    direction,
    obstacles: nodes.map((n) => n.id),
    labelSizes: input.labelSizes,
  });

  const drawn: Box[] = [...boxes.values()];
  for (const { points, label } of routes.values()) {
    drawn.push(...points.map((p) => ({ ...p, width: 0, height: 0 })));
    if (label) drawn.push(label);
  }
  const all = around(drawn)!;
  const origin = { x: Math.floor(all.x) - MARGIN, y: Math.floor(all.y) - MARGIN };
  const shift = <T extends Point>(p: T): T => ({ ...p, x: p.x - origin.x, y: p.y - origin.y });
  return {
    origin,
    width: Math.ceil(all.x + all.width) + MARGIN - origin.x,
    height: Math.ceil(all.y + all.height) + MARGIN - origin.y,
    boxes: new Map([...boxes].map(([id, box]) => [id, shift(box)])),
    routes: new Map(
      [...routes].map(([id, { points, label }]) => [
        id,
        { points: points.map(shift), ...(label && { label: shift(label) }) },
      ]),
    ),
  };
}

/** The smallest box around some boxes. */
function around(boxes: readonly Box[]): Box | undefined {
  if (boxes.length === 0) return undefined;
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map((b) => b.x + b.width)) - x,
    height: Math.max(...boxes.map((b) => b.y + b.height)) - y,
  };
}

function placeNodes({ model, nodeSizes, nodeSpacing, layerSpacing }: FreeInput): Map<string, Box> {
  const boxes = new Map<string, Box>();
  const centred = (id: string, { x, y }: Point): Box => {
    const { width, height } = nodeSizes.get(id)!;
    return { x: x - width / 2, y: y - height / 2, width, height };
  };
  for (const { id, position } of model.nodes) {
    if (position) boxes.set(id, centred(id, position));
  }
  const waiting = new Set(model.nodes.filter((n) => !boxes.has(n.id)).map((n) => n.id));
  const linked = (id: string): { edge: GraphEdge; other: Box } | undefined => {
    for (const edge of model.edges) {
      const otherId = edge.source === id ? edge.target : edge.target === id ? edge.source : id;
      const other = waiting.has(otherId) ? undefined : boxes.get(otherId);
      if (other) return { edge, other };
    }
    return undefined;
  };
  while (waiting.size > 0) {
    // Connected nodes first, so a chain grows from the end that has a place.
    const id = [...waiting].find(linked) ?? [...waiting][0]!;
    const link = linked(id);
    const size = nodeSizes.get(id)!;
    const groupId = model.nodes.find((n) => n.id === id)!.groupId;
    const mates = model.nodes.flatMap((n) => {
      const box = groupId !== undefined && n.groupId === groupId ? boxes.get(n.id) : undefined;
      return box ? [box] : [];
    });
    let box: Box;
    if (link) {
      box = beside(link.other, size, model.direction, link.edge.target === id, layerSpacing);
    } else {
      const above = around(mates.length > 0 ? mates : [...boxes.values()]);
      box = { x: above?.x ?? 0, y: above ? above.y + above.height + nodeSpacing : 0, ...size };
    }
    boxes.set(id, clear(box, [...boxes.values()], model.direction, nodeSpacing));
    waiting.delete(id);
  }
  return boxes;
}

/** A box after (or before) another one, in the direction the diagram reads. */
function beside(other: Box, size: Size, direction: Direction, after: boolean, gap: number): Box {
  const forwards = after === (direction === 'LR' || direction === 'TB');
  if (direction === 'LR' || direction === 'RL') {
    return {
      ...size,
      x: forwards ? other.x + other.width + gap : other.x - gap - size.width,
      y: other.y + (other.height - size.height) / 2,
    };
  }
  return {
    ...size,
    x: other.x + (other.width - size.width) / 2,
    y: forwards ? other.y + other.height + gap : other.y - gap - size.height,
  };
}

/** Moves a box across the reading direction until it touches nothing. */
function clear(box: Box, others: readonly Box[], direction: Direction, gap: number): Box {
  const across = direction === 'LR' || direction === 'RL';
  let free = box;
  for (;;) {
    const hit = others.find((o) => overlaps(o, free));
    if (!hit) return free;
    free = across
      ? { ...free, y: hit.y + hit.height + gap }
      : { ...free, x: hit.x + hit.width + gap };
  }
}

/** Every group's frame, drawn around what is in it. */
function groupFrames({ model, groupSizes, padding }: FreeInput, nodes: ReadonlyMap<string, Box>) {
  const frames = new Map<string, Box>();
  const frame = (id: string): Box => {
    const known = frames.get(id);
    if (known) return known;
    const inside = around([
      ...model.nodes.filter((n) => n.groupId === id).map((n) => nodes.get(n.id)!),
      ...model.groups.filter((g) => g.parentId === id).map((g) => frame(g.id)),
    ]) ?? { x: 0, y: 0, width: 0, height: 0 };
    const least = groupSizes.get(id)!;
    const top = padding.top.get(id)!;
    const box = {
      x: inside.x - padding.side,
      y: inside.y - top,
      width: Math.max(least.width, inside.width + 2 * padding.side),
      height: Math.max(least.height, inside.height + top + padding.side),
    };
    frames.set(id, box);
    return box;
  };
  for (const { id } of model.groups) frame(id);
  return frames;
}
