import type { NodeShape } from './model.js';

/** Small symbols that carry meaning by themselves. Like Mermaid, they are drawn without a label. */
const SYMBOLS: ReadonlySet<NodeShape> = new Set<NodeShape>([
  'start',
  'stop',
  'junction',
  'summary',
  'fork',
  'collate',
  'bolt',
]);

const NOTES: ReadonlySet<NodeShape> = new Set<NodeShape>([
  'text',
  'comment',
  'comment-right',
  'comment-both',
]);

/** Whether a shape is a small symbol, drawn without its label. */
export const isSymbol = (shape: NodeShape): boolean => SYMBOLS.has(shape);

/** Whether an icon belongs in a shape. Symbols have no room, and notes are words, not things. */
export const takesIcon = (shape: NodeShape): boolean => !SYMBOLS.has(shape) && !NOTES.has(shape);
