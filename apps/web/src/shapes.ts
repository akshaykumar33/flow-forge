import type {
  Bend,
  GraphEdge,
  GraphModel,
  LineMotion,
  NodeMotion,
  NodeShape,
} from '@flowforge/core';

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
  ellipse: 'Ellipse',
  pentagon: 'Pentagon',
  octagon: 'Octagon',
  star: 'Star',
  plus: 'Plus',
  heart: 'Heart',
  shield: 'Shield',
  'arrow-right': 'Arrow right',
  'arrow-left': 'Arrow left',
  'arrow-both': 'Arrow both ways',
  chevron: 'Chevron',
  ticket: 'Ticket',
  speech: 'Speech bubble',
  server: 'Server',
  phone: 'Phone',
  laptop: 'Laptop',
  cube: 'Cube',
  house: 'House',
  gear: 'Gear',
  envelope: 'Envelope',
};

export const SHAPE_LIST = Object.entries(SHAPES) as [Drawable, string][];
export const shapeName = (shape: NodeShape) => (shape === 'unknown' ? 'Unknown' : SHAPES[shape]);

/** The label as the source has it. A naming rule only changes what the diagram shows. */
export const sourceLabel = (node: GraphModel['nodes'][number]) =>
  node.inferences.find((i) => i.key === 'original-label')?.value ?? node.label;

type Ends = Pick<GraphEdge, 'arrowStart' | 'arrowEnd'>;
export interface LineKind extends Ends {
  id: string;
  name: string;
  /** More words that find it. */
  words: string;
  stroke: GraphEdge['stroke'];
  bend?: Bend;
}

const STROKES = [
  ['solid', '', 'solid plain'],
  ['dotted', 'Dashed', 'dotted broken'],
  ['thick', 'Thick', 'bold heavy'],
] as const;
const ENDS: [name: string, words: string, ends: Ends][] = [
  ['arrow', 'one way', { arrowStart: 'none', arrowEnd: 'arrow' }],
  ['two-way arrow', 'both bidirectional double', { arrowStart: 'arrow', arrowEnd: 'arrow' }],
  ['line', 'no arrow', { arrowStart: 'none', arrowEnd: 'none' }],
  ['dot end', 'circle', { arrowStart: 'none', arrowEnd: 'circle' }],
  ['dots at both ends', 'circle', { arrowStart: 'circle', arrowEnd: 'circle' }],
  ['cross end', 'x blocked', { arrowStart: 'none', arrowEnd: 'cross' }],
  ['crosses at both ends', 'x blocked', { arrowStart: 'cross', arrowEnd: 'cross' }],
];
const capital = (text: string) => text[0]!.toUpperCase() + text.slice(1);
const ARROW: Ends = { arrowStart: 'none', arrowEnd: 'arrow' };

/** Every line Mermaid can write, then the corners FlowForge can give one. */
export const LINES: readonly LineKind[] = [
  ...STROKES.flatMap(([stroke, name, more]) =>
    ENDS.map(([end, words, ends]) => ({
      id: `${stroke}-${end.replaceAll(' ', '-')}`,
      name: capital(`${name} ${end}`.trim()),
      words: `${more} ${words} connection connector`,
      stroke,
      ...ends,
    })),
  ),
  ...(['sharp', 'rounded', 'curved'] as const).map((bend) => ({
    id: `bend-${bend}`,
    name: `${capital(bend)} corners`,
    words: 'bend elbow curve line connection',
    stroke: 'solid' as const,
    bend,
    ...ARROW,
  })),
  {
    id: 'invisible',
    name: 'Hidden link',
    words: 'invisible line spacing',
    stroke: 'invisible',
    arrowStart: 'none',
    arrowEnd: 'none',
  },
];

export const LINE_MOTION_NAMES: Readonly<Record<LineMotion, string>> = {
  flow: 'Flow',
  slow: 'Slow flow',
  dots: 'Running dots',
  comet: 'Comet',
  pulse: 'Line pulse',
};
export const NODE_MOTION_NAMES: Readonly<Record<NodeMotion, string>> = {
  pulse: 'Pulse ring',
  glow: 'Glow',
  border: 'Moving border',
  float: 'Float',
  shake: 'Shake',
  blink: 'Blink',
};
