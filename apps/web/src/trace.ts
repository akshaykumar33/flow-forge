import type { GraphModel } from '@flowforge/core';
import { toneOf, type Theme, type Tone } from '@flowforge/renderer';

export const TONE_NAMES: Readonly<Record<Tone, string>> = {
  compute: 'Compute',
  data: 'Data',
  messaging: 'Messaging',
  network: 'Network',
  security: 'Security',
  people: 'People',
};

type Node = GraphModel['nodes'][number];
export const toneOfNode = (node: Node) =>
  toneOf(node.inferences.find((i) => i.key === 'category')?.value);

/** The kinds present in a diagram, in a fixed order. */
export const tonesIn = (model: GraphModel): Tone[] => {
  const present = new Set(model.nodes.map(toneOfNode));
  return (Object.keys(TONE_NAMES) as Tone[]).filter((t) => present.has(t));
};

/** Whether colours mean something here: the theme has them and there are kinds to tell apart. */
export const hasLegend = (model: GraphModel, theme: Theme) =>
  theme.tones !== undefined && tonesIn(model).length > 1;

/**
 * Icon colour for a node: its kind's. Without a legend colour carries no meaning, so icons take
 * the accent; with one, an unknown kind stays neutral rather than looking like a known one.
 */
export function iconColour(model: GraphModel, node: Node, theme: Theme): string {
  if (!hasLegend(model, theme)) return theme.accent;
  const tone = toneOfNode(node);
  return (tone && theme.tones?.[tone]) ?? theme.nodeStroke;
}

export interface Trace {
  nodes: ReadonlySet<string>;
  edges: ReadonlySet<string>;
}

/** A node, everything one connection away from it, and those connections. */
export function traceNode(model: GraphModel, id: string): Trace {
  const edges = model.edges.filter((e) => e.source === id || e.target === id);
  return {
    nodes: new Set([id, ...edges.flatMap((e) => [e.source, e.target])]),
    edges: new Set(edges.map((e) => e.id)),
  };
}

/** Every node of one kind, and the connections between them. */
export function traceTone(model: GraphModel, tone: Tone): Trace {
  const nodes = new Set(model.nodes.filter((n) => toneOfNode(n) === tone).map((n) => n.id));
  const edges = model.edges.filter((e) => nodes.has(e.source) && nodes.has(e.target));
  return { nodes, edges: new Set(edges.map((e) => e.id)) };
}

/** Marks the traced elements on the canvas; `undefined` clears it. Styled in globals.css. */
export function showTrace(root: SVGSVGElement, trace: Trace | undefined): void {
  root.toggleAttribute('data-tracing', trace !== undefined);
  for (const el of root.querySelectorAll('[data-node-id]')) {
    el.toggleAttribute('data-lit', trace?.nodes.has(el.getAttribute('data-node-id')!) ?? false);
  }
  for (const el of root.querySelectorAll('[data-edge-id]')) {
    el.toggleAttribute('data-lit', trace?.edges.has(el.getAttribute('data-edge-id')!) ?? false);
  }
}
