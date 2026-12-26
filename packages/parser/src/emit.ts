import { FIGURES } from '@flowforge/core';
import type {
  ArrowHead,
  Bend,
  Figure,
  Diagnostic,
  GraphEdge,
  GraphGroup,
  GraphModel,
  GraphNode,
  NodeShape,
} from '@flowforge/core';
import { SHAPE_NAMES } from './shape-names.js';

export type EmitResult =
  | {
      ok: true;
      source: string;
      /**
       * Information the Mermaid text cannot carry. Empty means parsing `source` gives back an
       * equivalent model.
       */
      losses: Diagnostic[];
    }
  | { ok: false; diagnostics: Diagnostic[] };

/** Ids Mermaid reads as plain node ids. Keywords are excluded because they open or end blocks. */
export const isSafeId = (id: string) => SAFE_ID.test(id) && !RESERVED_IDS.has(id.toLowerCase());
const SAFE_ID = /^[A-Za-z0-9_][A-Za-z0-9_-]*$/;
const RESERVED_IDS = new Set([
  'end',
  'subgraph',
  'graph',
  'flowchart',
  'direction',
  'style',
  'class',
  'classdef',
  'click',
  'linkstyle',
  'call',
  'href',
]);

/** Shapes with bracket syntax. The rest are written as `id@{ shape: name, label: "..." }`. */
const SHAPE_BRACKETS: Partial<Record<NodeShape, [string, string]>> = {
  rectangle: ['[', ']'],
  rounded: ['(', ')'],
  stadium: ['([', '])'],
  subroutine: ['[[', ']]'],
  cylinder: ['[(', ')]'],
  circle: ['((', '))'],
  'double-circle': ['(((', ')))'],
  asymmetric: ['>', ']'],
  diamond: ['{', '}'],
  hexagon: ['{{', '}}'],
  parallelogram: ['[/', '/]'],
  'parallelogram-alt': ['[\\', '\\]'],
  trapezoid: ['[/', '\\]'],
  'trapezoid-alt': ['[\\', '/]'],
};

const HEAD_START: Record<ArrowHead, string> = { none: '', arrow: '<', circle: 'o', cross: 'x' };
const HEAD_END: Record<ArrowHead, string> = { none: '', arrow: '>', circle: 'o', cross: 'x' };

/**
 * Writes a model as Mermaid flowchart source. Deterministic: the same model always gives the
 * same text. Node declarations come first in model order, so a re-parse keeps that order;
 * subgraphs then list their members; edges come last.
 */
export function toMermaid(model: GraphModel): EmitResult {
  const invalid = [...model.nodes, ...model.groups, ...model.edges]
    .map((element) => element.id)
    .filter((id) => !isSafeId(id));
  if (invalid.length > 0) {
    return {
      ok: false,
      diagnostics: invalid.map((id) => ({
        severity: 'error',
        code: 'emit-invalid-id',
        message: `"${id}" cannot be written as a Mermaid id. Use letters, digits, "_" or "-", and avoid keywords such as "end".`,
        elementId: id,
      })),
    };
  }

  const losses: Diagnostic[] = [];
  const lines = [`flowchart ${model.direction}`];

  for (const node of model.nodes) {
    let shape = node.shape;
    if (shape === 'unknown') {
      shape = 'rectangle';
      losses.push(
        loss(
          'emit-shape-unknown',
          `Node "${node.id}" has no known shape; written as a rectangle.`,
          node.id,
        ),
      );
    }
    lines.push(`  ${declaration({ ...node, shape })}`);
    if (node.inferences.length > 0) {
      const keys = node.inferences.map((i) => i.key).join(', ');
      losses.push(
        loss(
          'emit-inferences-dropped',
          `Node "${node.id}" metadata (${keys}) cannot be written to Mermaid; keep the JSON model to preserve it.`,
          node.id,
        ),
      );
    }
  }

  const childGroups = new Map<string | undefined, GraphGroup[]>();
  for (const group of model.groups) {
    childGroups.set(group.parentId, [...(childGroups.get(group.parentId) ?? []), group]);
  }
  const writeGroup = (group: GraphGroup, depth: number) => {
    const pad = '  '.repeat(depth);
    lines.push(`${pad}subgraph ${group.id}["${escapeLabel(group.label)}"]`);
    if (group.direction) lines.push(`${pad}  direction ${group.direction}`);
    for (const child of childGroups.get(group.id) ?? []) writeGroup(child, depth + 1);
    for (const node of model.nodes) {
      if (node.groupId === group.id) lines.push(`${pad}  ${node.id}`);
    }
    lines.push(`${pad}end`);
  };
  for (const group of childGroups.get(undefined) ?? []) writeGroup(group, 1);

  for (const node of model.nodes) lines.push(...nodeClasses(node).map((line) => `  ${line}`));

  const usedIds = new Set([...model.nodes, ...model.groups, ...model.edges].map((x) => x.id));
  const seenPairs = new Map<string, number>();
  for (const edge of model.edges) {
    const pairKey = `${edge.source}\u0000${edge.target}`;
    const index = seenPairs.get(pairKey) ?? 0;
    seenPairs.set(pairKey, index + 1);
    // Mermaid derives `L_<source>_<target>_<n>`; write the id only when it differs.
    const autoId = `L_${edge.source}_${edge.target}_${index}`;
    let id = edge.id === autoId ? '' : edge.id;
    if (id === '' && edgeSettings(edge, 'x').length > 0) {
      id = freeEdgeId((name) => usedIds.has(name));
      usedIds.add(id);
    }
    lines.push(`  ${edge.source} ${id && `${id}@`}${arrowText(edge, losses)} ${edge.target}`);
    if (id) lines.push(...edgeSettings(edge, id).map((line) => `  ${line}`));
  }

  return { ok: true, source: lines.join('\n') + '\n', losses };
}

const isFigure = (shape: NodeShape): shape is Figure =>
  (FIGURES as readonly string[]).includes(shape);

/** A node written out in full: `id["Label"]`. Its classes are separate lines. */
export function declaration({
  id,
  label,
  shape,
  icon,
}: Pick<GraphNode, 'id' | 'label' | 'shape' | 'icon'>) {
  const known = shape === 'unknown' || isFigure(shape) ? 'rectangle' : shape;
  const brackets = SHAPE_BRACKETS[known];
  const quoted = `"${escapeLabel(label)}"`;
  if (brackets && icon === undefined) return `${id}${brackets[0]}${quoted}${brackets[1]}`;
  const picture = icon === undefined ? '' : `icon: "${icon}", `;
  // This syntax is YAML, where a backslash starts an escape.
  return `${id}@{ shape: ${SHAPE_NAMES[known][0]}, ${picture}label: ${quoted.replaceAll('\\', '#92;')} }`;
}

/** Statements for what Mermaid has no syntax for. */
export const nodeClasses = ({
  id,
  shape,
  motion,
  position,
  size,
}: Pick<GraphNode, 'id' | 'shape' | 'motion' | 'position' | 'size'>) => [
  ...(isFigure(shape) ? [`class ${id} shape-${shape}`] : []),
  ...(motion ? [`class ${id} motion-${motion}`] : []),
  ...(position ? [`class ${id} ${positionClass(position)}`] : []),
  ...(size ? [`class ${id} ${sizeClass(size)}`] : []),
];

/** A class cannot hold a minus sign before a number, so it is written as m. */
const whole = (value: number) => (value < 0 ? `m${-value}` : String(value));
export const positionClass = ({ x, y }: NonNullable<GraphNode['position']>) =>
  `at-${whole(x)}-${whole(y)}`;
export const sizeClass = ({ width, height }: NonNullable<GraphNode['size']>) =>
  `size-${width}-${height}`;

const CURVES: Record<Bend, string> = { sharp: 'stepAfter', rounded: 'rounded', curved: 'basis' };

/** Statements that bend or animate the connection with this name. */
export function edgeSettings({ bend, motion }: Pick<GraphEdge, 'bend' | 'motion'>, id: string) {
  const native = motion === 'flow' ? 'fast' : motion === 'slow' ? 'slow' : undefined;
  const settings = [
    ...(native ? [`animation: ${native}`] : []),
    ...(bend ? [`curve: ${CURVES[bend]}`] : []),
  ];
  return [
    ...(settings.length > 0 ? [`${id}@{ ${settings.join(', ')} }`] : []),
    ...(motion && !native ? [`class ${id} motion-${motion}`] : []),
  ];
}

/** Settings need a connection with a name. Mermaid's own docs use e1, e2 and so on. */
export function freeEdgeId(taken: (id: string) => boolean): string {
  for (let n = 1; ; n++) if (!taken(`e${n}`)) return `e${n}`;
}

/** An arrow with its label: `-->|"yes"|`. */
export const arrowText = (edge: GraphEdge, losses: Diagnostic[] = []) =>
  arrow(edge, losses) + (edge.label === '' ? '' : `|"${escapeLabel(edge.label)}"|`);

function arrow(edge: GraphEdge, losses: Diagnostic[]): string {
  if (edge.stroke === 'invisible') {
    if (edge.arrowStart !== 'none' || edge.arrowEnd !== 'none') {
      losses.push(
        loss(
          'emit-arrowhead-dropped',
          `Edge "${edge.id}" is invisible; Mermaid cannot draw arrowheads on it.`,
          edge.id,
        ),
      );
    }
    return '~~~';
  }
  let start = edge.arrowStart;
  const end = edge.arrowEnd;
  // Mermaid only draws a start head when it matches the end head (`<-->`, `o--o`, `x--x`).
  if (start !== 'none' && start !== end) {
    losses.push(
      loss(
        'emit-arrowhead-dropped',
        `Edge "${edge.id}" start head "${start}" differs from its end head; Mermaid can only write matching heads, so it was dropped.`,
        edge.id,
      ),
    );
    start = 'none';
  }
  if (end === 'none') return { solid: '---', thick: '===', dotted: '-.-' }[edge.stroke];
  const line = { solid: '--', thick: '==', dotted: '-.-' }[edge.stroke];
  return `${HEAD_START[start]}${line}${HEAD_END[end]}`;
}

/**
 * Quoted Mermaid strings end at `"`, and Mermaid strips text that looks like an HTML tag, so
 * these characters, and line breaks, are written as Mermaid entity codes. `&` and `#` are encoded
 * too, so label text such as `&lt;` or `#quot;` is not read back as an entity.
 */
function escapeLabel(text: string): string {
  return text.replace(/[&#"<>\n]/g, (ch) => `#${ch.codePointAt(0)};`);
}

function loss(code: string, message: string, elementId: string): Diagnostic {
  return { severity: 'warning', code, message, elementId };
}
