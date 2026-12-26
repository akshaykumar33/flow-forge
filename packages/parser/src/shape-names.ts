import type { Figure, NodeShape } from '@flowforge/core';

/**
 * Every name Mermaid accepts for each shape. The first is Mermaid's short name, which export
 * writes; the rest are its aliases and the internal names its bracket syntax produces.
 */
export const SHAPE_NAMES: Record<
  Exclude<NodeShape, Figure | 'unknown'>,
  readonly [string, ...string[]]
> = {
  rectangle: ['rect', 'proc', 'process', 'rectangle', 'square', 'squareRect'],
  rounded: ['rounded', 'event', 'round', 'roundedRect'],
  stadium: ['stadium', 'terminal', 'pill'],
  subroutine: ['fr-rect', 'subprocess', 'subproc', 'framed-rectangle', 'subroutine'],
  cylinder: ['cyl', 'db', 'database', 'cylinder'],
  circle: ['circle', 'circ'],
  'double-circle': ['dbl-circ', 'double-circle', 'doublecircle'],
  asymmetric: ['odd', 'rect_left_inv_arrow'],
  diamond: ['diam', 'decision', 'diamond', 'question'],
  hexagon: ['hex', 'hexagon', 'prepare'],
  parallelogram: ['lean-r', 'lean-right', 'in-out', 'lean_right'],
  'parallelogram-alt': ['lean-l', 'lean-left', 'out-in', 'lean_left'],
  trapezoid: ['trap-b', 'priority', 'trapezoid-bottom', 'trapezoid'],
  'trapezoid-alt': ['trap-t', 'manual', 'trapezoid-top', 'inv-trapezoid', 'inv_trapezoid'],
  document: ['doc', 'document'],
  documents: ['docs', 'documents', 'st-doc', 'stacked-document'],
  'lined-document': ['lin-doc', 'lined-document'],
  'tagged-document': ['tag-doc', 'tagged-document'],
  processes: ['st-rect', 'procs', 'processes', 'stacked-rectangle'],
  'lined-process': ['lin-rect', 'lined-rectangle', 'lined-process', 'lin-proc', 'shaded-process'],
  'divided-process': ['div-rect', 'div-proc', 'divided-rectangle', 'divided-process'],
  'tagged-process': ['tag-rect', 'tagged-rectangle', 'tag-proc', 'tagged-process'],
  card: ['notch-rect', 'card', 'notched-rectangle'],
  'internal-storage': ['win-pane', 'internal-storage', 'window-pane'],
  'data-store': ['datastore', 'data-store'],
  'stored-data': ['bow-rect', 'stored-data', 'bow-tie-rectangle'],
  'horizontal-cylinder': ['h-cyl', 'das', 'horizontal-cylinder'],
  'lined-cylinder': ['lin-cyl', 'disk', 'lined-cylinder'],
  bucket: ['bucket'],
  'manual-input': ['sl-rect', 'manual-input', 'sloped-rectangle'],
  display: ['curv-trap', 'curved-trapezoid', 'display'],
  delay: ['delay', 'half-rounded-rectangle'],
  'loop-limit': ['notch-pent', 'loop-limit', 'notched-pentagon'],
  'paper-tape': ['flag', 'paper-tape'],
  triangle: ['tri', 'extract', 'triangle'],
  'triangle-down': ['flip-tri', 'manual-file', 'flipped-triangle'],
  cloud: ['cloud'],
  person: ['person'],
  browser: ['browser'],
  console: ['console'],
  folder: ['folder', 'directory'],
  bang: ['bang'],
  text: ['text'],
  comment: ['brace', 'comment', 'brace-l'],
  'comment-right': ['brace-r'],
  'comment-both': ['braces'],
  start: ['sm-circ', 'start', 'small-circle', 'stateStart'],
  stop: ['fr-circ', 'stop', 'framed-circle', 'stateEnd'],
  junction: ['f-circ', 'junction', 'filled-circle'],
  summary: ['cross-circ', 'summary', 'crossed-circle'],
  fork: ['fork', 'join', 'forkJoin'],
  collate: ['hourglass', 'collate'],
  bolt: ['bolt', 'com-link', 'lightning-bolt'],
};

export const SHAPE_BY_NAME: ReadonlyMap<string, NodeShape> = new Map(
  Object.entries(SHAPE_NAMES).flatMap(([shape, names]) =>
    names.map((name) => [name, shape as NodeShape] as const),
  ),
);
