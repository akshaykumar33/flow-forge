import type { GraphEdge, GraphModel, GraphNode } from '@flowforge/core';
import type { Box, Point } from '@flowforge/layout';
import { parse, toMermaid, type Edit } from '@flowforge/parser';
import { toast } from 'sonner';
import { change, newId } from './editing';
import { hit } from './hit';
import {
  aligned,
  around,
  clear,
  distributed,
  groupsWithin,
  middleOf,
  moveBy,
  pins,
  regrouped,
  toSource,
  type Alignment,
  type Axis,
  type Boxes,
} from './placing';
import { sourceLabel } from './shapes';
import { useEditor } from './store';

/** Room for a pasted node that does not say how large it is. */
const USUAL = { width: 150, height: 70 };

const put = (moved: Boxes): Promise<boolean> => {
  const { model, layout } = useEditor.getState();
  if (!model || !layout) return Promise.resolve(false);
  return change(pins(model, layout, moved));
};

/** Moves nodes, into and out of groups as well. Everything else stays where it is. */
export function moveNodes(ids: readonly string[], by: Point): Promise<boolean> {
  const { model, layout } = useEditor.getState();
  if (!model || !layout) return Promise.resolve(false);
  const moved = moveBy(layout, ids, by);
  const moves = [...regrouped(model, layout, moved)].map(([id, groupId]): Edit => ({
    type: 'move-node',
    id,
    ...(groupId !== undefined && { groupId }),
  }));
  return change([pins(model, layout, moved), ...moves]);
}

export const resizeNode = (id: string, box: Box) => put({ [id]: box });

export function align(how: Alignment): Promise<boolean> {
  const { layout, selectedIds } = useEditor.getState();
  return layout ? put(aligned(layout, selectedIds, how)) : Promise.resolve(false);
}

export function distribute(axis: Axis): Promise<boolean> {
  const { layout, selectedIds } = useEditor.getState();
  return layout ? put(distributed(layout, selectedIds, axis)) : Promise.resolve(false);
}

/** Forgets where nodes were put, so that FlowForge arranges the diagram again. */
export async function tidyUp(): Promise<void> {
  const { model } = useEditor.getState();
  const placed = model?.nodes.filter((n) => n.position) ?? [];
  if (placed.length === 0) return;
  await change({
    type: 'place',
    nodes: Object.fromEntries(placed.map((n) => [n.id, { position: null }])),
  });
}

/** Some nodes and the connections between them, as the source has them. */
function part({ nodes, edges }: GraphModel, ids: readonly string[]) {
  const chosen = new Set(ids);
  return {
    nodes: nodes
      .filter((n) => chosen.has(n.id))
      .map((n): GraphNode => ({ ...n, label: sourceLabel(n), inferences: [] })),
    edges: edges.filter((e) => chosen.has(e.source) && chosen.has(e.target)),
  };
}

/** The same with ids that are free in this source. */
function renamed({ nodes, edges }: { nodes: GraphNode[]; edges: GraphEdge[] }, source: string) {
  const ids = new Map<string, string>();
  let taken = source;
  for (const { id, label } of nodes) {
    const fresh = newId(label || id, taken);
    ids.set(id, fresh);
    taken += ` ${fresh}`;
  }
  const seen = new Map<string, number>();
  return {
    nodes: nodes.map((n) => ({ ...n, id: ids.get(n.id)! })),
    edges: edges.map((e) => {
      const [from, to] = [ids.get(e.source)!, ids.get(e.target)!];
      const pair = `L_${from}_${to}`;
      const nth = seen.get(pair) ?? 0;
      seen.set(pair, nth + 1);
      // The name Mermaid gives a connection that has none.
      return { ...e, id: `${pair}_${nth}`, source: from, target: to };
    }),
  };
}

/**
 * Copies nodes and the connections between them, and selects the copies. They go into free space
 * close by, unless they were dragged somewhere.
 */
export async function duplicate(ids: readonly string[], to?: Point): Promise<void> {
  if (ids.length === 0) return;
  let made: string[] = [];
  const done = await change((source) => {
    const { model, layout } = useEditor.getState();
    if (!model || !layout) return { type: 'add', nodes: [], edges: [] };
    // The frame of a group that is copied as a whole needs room too.
    const frames = [...groupsWithin(model, ids)].flatMap((id) => layout.groups[id] ?? []);
    const boxes = [...ids.flatMap((id) => layout.nodes[id] ?? []), ...frames];
    const by = to ?? clear(boxes, [...Object.values(layout.nodes), ...frames]);
    const moved = moveBy(layout, ids, by);
    const original = part(model, ids);
    const nodes = original.nodes.map((n) => {
      const box = moved[n.id];
      return box ? { ...n, position: toSource(layout, middleOf(box)) } : n;
    });
    const copy = renamed({ ...original, nodes }, source);
    made = copy.nodes.map((n) => n.id);
    return [pins(model, layout), { type: 'add', ...copy }];
  });
  if (done) useEditor.getState().selectMany(made);
}

let clip: string | undefined;

/** The selected nodes as Mermaid, which any other tool can read too. */
export function copyText(): string | undefined {
  const { model, layout, selectedIds } = useEditor.getState();
  if (!model || !layout || selectedIds.length === 0) return undefined;
  const { nodes, edges } = part(model, selectedIds);
  const result = toMermaid({
    ...model,
    groups: [],
    edges,
    nodes: nodes.map(({ groupId: _group, ...n }) => {
      const box = layout.nodes[n.id];
      return box ? { ...n, position: toSource(layout, middleOf(box)) } : n;
    }),
  });
  if (!result.ok) return undefined;
  clip = result.source;
  return clip;
}

/** Copies from a menu, where there is no copy event to answer. */
export async function copyToClipboard(): Promise<void> {
  const text = copyText();
  if (text === undefined) return;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // The browser said no. Pasting here still works, because the text is kept.
  }
}

/** Adds nodes from Mermaid text: ones copied here, or a diagram from anywhere else. */
export async function paste(text = clip, at?: Point): Promise<void> {
  if (text === undefined) {
    toast.message('Copy something first, then paste it.');
    return;
  }
  const parsed = /^\s*(?:%%[^\n]*\n\s*)*(?:flowchart|graph)\b/.test(text)
    ? await parse(text)
    : undefined;
  if (!parsed?.ok || parsed.model.nodes.length === 0) {
    toast.message('Only Mermaid flowcharts can be pasted onto the diagram.');
    return;
  }
  const { nodes, edges } = parsed.model;
  // Groups are not copied, so a connection to one has nothing to join.
  const known = new Set(nodes.map((n) => n.id));
  const pasted = {
    nodes: nodes.map(({ groupId: _group, ...n }) => n),
    edges: edges.filter((e) => known.has(e.source) && known.has(e.target)),
  };
  let made: string[] = [];
  const done = await change((source) => {
    const copy = renamed(pasted, source);
    made = copy.nodes.map((n) => n.id);
    const { model, layout } = useEditor.getState();
    const places = copy.nodes.flatMap((n) =>
      n.position ? [{ ...n.position, width: 0, height: 0 }] : [],
    );
    if (!model || !layout || places.length < copy.nodes.length) return { type: 'add', ...copy };
    const middle = middleOf(around(places));
    const origin = layout.origin ?? { x: 0, y: 0 };
    const boxes = copy.nodes.map(({ position, size = USUAL }) => ({
      x: position!.x - origin.x - size.width / 2,
      y: position!.y - origin.y - size.height / 2,
      ...size,
    }));
    const by = clear(boxes, Object.values(layout.nodes));
    const to = at ? toSource(layout, at) : { x: middle.x + by.x, y: middle.y + by.y };
    const placed = copy.nodes.map((n) => {
      const position = {
        x: Math.round(n.position!.x + to.x - middle.x),
        y: Math.round(n.position!.y + to.y - middle.y),
      };
      const { groupId } = hit(layout, { x: position.x - origin.x, y: position.y - origin.y });
      return { ...n, position, ...(groupId !== undefined && { groupId }) };
    });
    return [pins(model, layout), { type: 'add', nodes: placed, edges: copy.edges }];
  });
  if (done) useEditor.getState().selectMany(made);
}
