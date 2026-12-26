/**
 * The only module that reads Mermaid's internal flowchart database (ADR-0004). Everything Mermaid
 * calls a "vertex", "link" or "subgraph" is translated to the FlowForge model here, so a Mermaid
 * upgrade that renames internals breaks this file and its compatibility tests, nothing else.
 */
import type {
  ArrowHead,
  Diagnostic,
  Direction,
  GraphEdge,
  GraphGroup,
  GraphModel,
  GraphNode,
  NodeShape,
} from '@flowforge/core';
import {
  FIGURES,
  ICON,
  LINE_MOTIONS,
  MODEL_VERSION,
  NODE_MOTIONS,
  type Bend,
} from '@flowforge/core';
import { SHAPE_BY_NAME } from './shape-names.js';

/** The subset of Mermaid's FlowDB we rely on, typed by observation of mermaid@12.2.0. */
export interface MermaidFlowDb {
  getVertices(): Map<
    string,
    { id: string; text?: string; type?: string; icon?: string; classes?: string[] }
  >;
  getEdges(): {
    id?: string;
    start: string;
    end: string;
    text?: string;
    type?: string;
    stroke?: string;
    animate?: boolean;
    animation?: string;
    interpolate?: string;
    classes?: string[];
  }[];
  getSubGraphs(): { id: string; title?: string; nodes: string[]; dir?: string }[];
  getDirection(): string | undefined;
}

const ARROW_HEADS: Record<string, ArrowHead> = {
  point: 'arrow',
  circle: 'circle',
  cross: 'cross',
  open: 'none',
};

const STROKES: Record<string, GraphEdge['stroke']> = {
  normal: 'solid',
  thick: 'thick',
  dotted: 'dotted',
  invisible: 'invisible',
};

export function flowDbToModel(db: MermaidFlowDb): { model: GraphModel; diagnostics: Diagnostic[] } {
  const diagnostics: Diagnostic[] = [];
  const subgraphs = db.getSubGraphs();
  const groupIds = new Set(subgraphs.map((s) => s.id));

  // Mermaid lists inner subgraphs first, and a node it places in several subgraphs belongs to
  // the first (innermost) one, so first assignment wins.
  const parentOf = new Map<string, string>();
  for (const subgraph of subgraphs) {
    for (const member of subgraph.nodes) {
      if (!parentOf.has(member)) parentOf.set(member, subgraph.id);
    }
  }

  const groups: GraphGroup[] = subgraphs.map((s) => {
    const direction = toDirection(s.dir);
    return {
      id: s.id,
      label: toLabel(s.title ?? s.id),
      ...optional('parentId', parentOf.get(s.id)),
      ...optional('direction', direction),
    };
  });

  const nodes: GraphNode[] = [];
  for (const vertex of db.getVertices().values()) {
    // An edge that targets a subgraph makes Mermaid also register a vertex with that id.
    if (groupIds.has(vertex.id)) continue;
    nodes.push({
      id: vertex.id,
      label: toLabel(vertex.text ?? vertex.id),
      shape: toShape(vertex, diagnostics),
      ...optional('icon', toIcon(vertex, diagnostics)),
      ...optional('motion', fromClass(vertex.classes, 'motion', NODE_MOTIONS)),
      ...optional('position', toPosition(vertex.classes)),
      ...optional('size', toSize(vertex.classes)),
      ...optional('groupId', parentOf.get(vertex.id)),
      inferences: [],
    });
  }

  const edges: GraphEdge[] = db.getEdges().map((edge, index) => {
    const [arrowStart, arrowEnd] = toArrowHeads(edge.type);
    return {
      id: edge.id ?? `L_${edge.start}_${edge.end}_${index}`,
      source: edge.start,
      target: edge.end,
      label: toLabel(edge.text ?? ''),
      stroke: STROKES[edge.stroke ?? 'normal'] ?? 'solid',
      arrowStart,
      arrowEnd,
      ...optional('bend', toBend(edge.interpolate)),
      ...optional('motion', toMotion(edge)),
    };
  });

  return {
    model: {
      version: MODEL_VERSION,
      diagramType: 'flowchart',
      direction: toDirection(db.getDirection()) ?? 'TB',
      nodes,
      edges,
      groups,
    },
    diagnostics,
  };
}

/**
 * What Mermaid has no syntax for is written as a class, such as `motion-pulse`. Mermaid itself
 * ignores classes it has no style for. The last one wins, as it does for styles.
 */
function fromClass<T extends string>(
  classes: readonly string[] | undefined,
  kind: 'shape' | 'motion',
  known: readonly T[],
): T | undefined {
  return known
    .map((name) => ({ name, at: (classes ?? []).lastIndexOf(`${kind}-${name}`) }))
    .filter(({ at }) => at >= 0)
    .sort((a, b) => b.at - a.at)[0]?.name;
}

/** Two whole numbers in a class, such as `at-120-m40`, where m is a minus sign. */
function pairFrom(
  classes: readonly string[] | undefined,
  kind: 'at' | 'size',
): [number, number] | undefined {
  const pattern = new RegExp(`^${kind}-(m?)(\\d{1,6})-(m?)(\\d{1,6})$`);
  const match = (classes ?? []).flatMap((name) => pattern.exec(name) ?? []).slice(-5);
  if (match.length === 0) return undefined;
  const number = (minus: string, digits: string) => (minus ? 0 - Number(digits) : Number(digits));
  return [number(match[1]!, match[2]!), number(match[3]!, match[4]!)];
}

function toPosition(classes: readonly string[] | undefined) {
  const at = pairFrom(classes, 'at');
  return at && { x: at[0], y: at[1] };
}

function toSize(classes: readonly string[] | undefined) {
  const [width = 0, height = 0] = pairFrom(classes, 'size') ?? [];
  return width > 0 && height > 0 ? { width, height } : undefined;
}

function toMotion(edge: { animate?: boolean; animation?: string; classes?: string[] }) {
  const named = fromClass(edge.classes, 'motion', LINE_MOTIONS);
  if (named) return named;
  if (edge.animation === 'slow') return 'slow';
  return edge.animate || edge.animation === 'fast' ? 'flow' : undefined;
}

/** Mermaid names curves by their mathematics. FlowForge draws three kinds of corner. */
function toBend(curve: string | undefined): Bend | undefined {
  if (curve === undefined) return undefined;
  if (curve === 'rounded') return 'rounded';
  return /^(?:linear|step)/.test(curve) ? 'sharp' : 'curved';
}

function toIcon(
  vertex: { id: string; icon?: string },
  diagnostics: Diagnostic[],
): string | undefined {
  if (vertex.icon === undefined || ICON.test(vertex.icon)) return vertex.icon;
  diagnostics.push({
    severity: 'warning',
    code: 'icon-unsupported',
    message: `Icon "${vertex.icon}" on node "${vertex.id}" is not a pack and a name, such as "ph:bell".`,
    elementId: vertex.id,
  });
  return undefined;
}

function toShape(
  vertex: { id: string; type?: string; classes?: string[] },
  diagnostics: Diagnostic[],
): NodeShape {
  const figure = fromClass(vertex.classes, 'shape', FIGURES);
  if (figure !== undefined) return figure;
  if (vertex.type === undefined) return 'rectangle';
  const shape = SHAPE_BY_NAME.get(vertex.type);
  if (shape !== undefined) return shape;
  diagnostics.push({
    severity: 'warning',
    code: 'shape-unsupported',
    message: `Shape "${vertex.type}" on node "${vertex.id}" is not supported yet; it will render as a generic box.`,
    elementId: vertex.id,
  });
  return 'unknown';
}

/** Mermaid encodes both ends in one string: `arrow_point`, `double_arrow_circle`, ... */
function toArrowHeads(type: string | undefined): [ArrowHead, ArrowHead] {
  const match = /^(double_)?arrow_(\w+)$/.exec(type ?? 'arrow_point');
  const head = ARROW_HEADS[match?.[2] ?? 'point'] ?? 'arrow';
  return [match?.[1] ? head : 'none', head];
}

function toDirection(dir: string | undefined): Direction | undefined {
  switch (dir) {
    case 'TB':
    case 'TD':
      return 'TB';
    case 'BT':
    case 'LR':
    case 'RL':
      return dir;
    default:
      return undefined;
  }
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: String.fromCharCode(0xa0),
};

/** Mermaid trims quoted labels when it reads them, so the model stores them trimmed too. */
function toLabel(text: string): string {
  return decodeEntities(text).trim();
}

/**
 * Mermaid HTML-escapes label text, and replaces its own entity codes (`#quot;`, `#35;`) with
 * placeholders (`ﬂ°quot¶ß`, `ﬂ°°35¶ß`) that it only decodes while rendering. The model stores
 * plain text, so both are decoded here; renderers escape on output.
 */
function decodeEntities(text: string): string {
  // HTML entities first: the placeholders contain no `&`, and decoding them last means a
  // user's `#amp;lt;` stays the literal text `&lt;` instead of being decoded twice.
  return decodeHtmlEntities(text)
    .replace(/ﬂ°°(\d+)¶ß/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/ﬂ°(\w+)¶ß/g, (_, name: string) => NAMED_ENTITIES[name] ?? `#${name};`);
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

/** Omits the key entirely when undefined, as `exactOptionalPropertyTypes` requires. */
function optional<K extends string, V>(key: K, value: V | undefined): Partial<Record<K, V>> {
  return value === undefined ? {} : ({ [key]: value } as Record<K, V>);
}
