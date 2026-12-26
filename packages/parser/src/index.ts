import { createMermaid, type MermaidApi } from './parse.js';

export {
  DEFAULT_MAX_EDGES,
  DEFAULT_MAX_SOURCE_LENGTH,
  type ParseOptions,
  type ParseResult,
} from './parse.js';
export { SHAPE_NAMES } from './shape-names.js';
export { isSafeId, toMermaid, type EmitResult } from './emit.js';
export {
  editSource,
  type Edit,
  type EditResult,
  type LineStyle,
  type Position,
  type Size,
} from './edit.js';

/** Browser entry: Mermaid uses the real `window`. Node resolves `./node.js` instead. */
export const { parse, drawChart } = createMermaid(
  async () => (await import('mermaid')).default as unknown as MermaidApi,
);
