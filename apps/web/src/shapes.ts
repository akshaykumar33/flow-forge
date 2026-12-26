import type { GraphModel, NodeShape } from '@flowforge/core';

type Drawable = Exclude<NodeShape, 'unknown'>;

/** What each shape usually stands for, in the order the library shows them. */
export const SHAPES: Readonly<Record<Drawable, string>> = {
  rectangle: 'Step',
  rounded: 'Rounded',
  diamond: 'Decision',
  stadium: 'Pill',
  circle: 'Circle',
  cylinder: 'Database',
  document: 'Document',
  person: 'Person',
  cloud: 'Cloud',
  browser: 'Browser',
  console: 'Terminal',
  parallelogram: 'Input',
  'parallelogram-alt': 'Output',
  hexagon: 'Prepare',
  subroutine: 'Subprocess',
  'manual-input': 'Manual input',
  trapezoid: 'Manual step',
  'trapezoid-alt': 'Funnel',
  delay: 'Delay',
  display: 'Display',
  'loop-limit': 'Loop limit',
  documents: 'Documents',
  'lined-document': 'Lined document',
  'tagged-document': 'Tagged document',
  processes: 'Processes',
  'lined-process': 'Lined step',
  'divided-process': 'Divided step',
  'tagged-process': 'Tagged step',
  card: 'Card',
  folder: 'Folder',
  bucket: 'Bucket',
  'data-store': 'Data store',
  'stored-data': 'Stored data',
  'internal-storage': 'Memory',
  'horizontal-cylinder': 'Queue',
  'lined-cylinder': 'Disk',
  'paper-tape': 'Paper tape',
  'double-circle': 'Double circle',
  triangle: 'Extract',
  'triangle-down': 'Merge',
  asymmetric: 'Flag',
  bang: 'Burst',
  text: 'Text',
  comment: 'Note, left',
  'comment-right': 'Note, right',
  'comment-both': 'Note, both',
  start: 'Start',
  stop: 'End',
  junction: 'Junction',
  summary: 'Summary',
  fork: 'Fork or join',
  collate: 'Collate',
  bolt: 'Signal',
};

export const SHAPE_LIST = Object.entries(SHAPES) as [Drawable, string][];
export const shapeName = (shape: NodeShape) => (shape === 'unknown' ? 'Unknown' : SHAPES[shape]);

/** The label as the source has it. A naming rule only changes what the diagram shows. */
export const sourceLabel = (node: GraphModel['nodes'][number]) =>
  node.inferences.find((i) => i.key === 'original-label')?.value ?? node.label;
