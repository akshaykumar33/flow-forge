import type { GraphEdge, GraphModel } from '@flowforge/core';

/** One connection being followed. `from` and `to` are in travel order, not source order. */
export interface FlowHop {
  edgeId: string;
  from: string;
  to: string;
  /** True when the hop travels against the way the edge is written (`a <-- b`). */
  reversed: boolean;
}

/** Hops that are the same number of steps from a starting point, shown together. */
export interface FlowStage {
  hops: FlowHop[];
}

export interface FlowPlan {
  starts: string[];
  stages: FlowStage[];
}

export interface FlowOptions {
  /** Follow only what is downstream of these elements. Default: every natural starting point. */
  from?: readonly string[];
}

/**
 * Orders a diagram's connections breadth first, following arrowheads. This is the order the
 * connections are drawn in, not a claim about timing or runtime behaviour.
 *
 * Every connection appears at most once, so cycles end. An edge without arrowheads has no
 * direction and is followed from whichever end is reached first; an edge with a head at both ends
 * likewise. Invisible edges only influence layout and are skipped. Deterministic: ties follow
 * model order.
 */
export function planFlow(model: GraphModel, options: FlowOptions = {}): FlowPlan {
  const edges = model.edges.filter((e) => e.stroke !== 'invisible');
  // Edges may end at a group, so groups take part like nodes do.
  const connected = new Set(edges.flatMap((e) => [e.source, e.target]));
  const vertices = [...model.nodes, ...model.groups]
    .map((v) => v.id)
    .filter((id) => connected.has(id));

  const exits = new Map<string, FlowHop[]>(vertices.map((id) => [id, []]));
  for (const edge of edges) {
    for (const hop of directions(edge)) exits.get(hop.from)?.push(hop);
  }

  const starts = options.from
    ? vertices.filter((id) => options.from!.includes(id))
    : naturalStarts(vertices, edges, exits);

  const stages: FlowStage[] = [];
  const used = new Set<string>();
  const reached = new Set(starts);
  let frontier = starts;
  while (frontier.length > 0) {
    const hops: FlowHop[] = [];
    const next: string[] = [];
    for (const id of frontier) {
      for (const hop of exits.get(id)!) {
        if (used.has(hop.edgeId)) continue;
        used.add(hop.edgeId);
        hops.push(hop);
        if (!reached.has(hop.to)) {
          reached.add(hop.to);
          next.push(hop.to);
        }
      }
    }
    if (hops.length > 0) stages.push({ hops });
    frontier = next;
  }
  return { starts, stages };
}

function directions(edge: GraphEdge): FlowHop[] {
  const forward = { edgeId: edge.id, from: edge.source, to: edge.target, reversed: false };
  const backward = { edgeId: edge.id, from: edge.target, to: edge.source, reversed: true };
  if (edge.arrowEnd !== 'none' && edge.arrowStart === 'none') return [forward];
  if (edge.arrowStart !== 'none' && edge.arrowEnd === 'none') return [backward];
  return [forward, backward];
}

/**
 * Elements nothing points at, plus one element for each part of the diagram those cannot reach
 * (a pure cycle has no beginning, so its first element in model order stands in).
 */
function naturalStarts(
  vertices: readonly string[],
  edges: readonly GraphEdge[],
  exits: ReadonlyMap<string, readonly FlowHop[]>,
): string[] {
  const pointedAt = new Set(
    edges
      .filter((e) => e.source !== e.target)
      .map((e) => (e.arrowStart !== 'none' && e.arrowEnd === 'none' ? e.source : e.target)),
  );
  const reached = new Set<string>();
  const visit = (start: string) => {
    const stack = [start];
    while (stack.length > 0) {
      const id = stack.pop()!;
      if (reached.has(id)) continue;
      reached.add(id);
      for (const hop of exits.get(id)!) stack.push(hop.to);
    }
  };
  const starts = new Set(vertices.filter((id) => !pointedAt.has(id)));
  starts.forEach(visit);
  for (const id of vertices) {
    if (reached.has(id)) continue;
    starts.add(id);
    visit(id);
  }
  return vertices.filter((id) => starts.has(id));
}
