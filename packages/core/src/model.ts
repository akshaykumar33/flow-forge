import { z } from 'zod';

/** Bump when the serialised shape changes incompatibly. */
export const MODEL_VERSION = 1;

/** 1-based line and column span in the original source. */
export const SourceRangeSchema = z.object({
  startLine: z.number().int().positive(),
  startColumn: z.number().int().positive(),
  endLine: z.number().int().positive(),
  endColumn: z.number().int().positive(),
});

export const DirectionSchema = z.enum(['TB', 'BT', 'LR', 'RL']);

/** Shapes FlowForge adds to Mermaid's own. In source they are a class: `class a shape-star`. */
export const FIGURES = [
  'ellipse',
  'pentagon',
  'octagon',
  'star',
  'plus',
  'heart',
  'shield',
  'arrow-right',
  'arrow-left',
  'arrow-both',
  'chevron',
  'ticket',
  'speech',
  'server',
  'phone',
  'laptop',
  'cube',
  'house',
  'gear',
  'envelope',
] as const;

/** How a connection moves. `flow` and `slow` are Mermaid's own two animations. */
export const LINE_MOTIONS = ['flow', 'slow', 'dots', 'comet', 'pulse'] as const;
export const NODE_MOTIONS = ['pulse', 'glow', 'border', 'float', 'shake', 'blink'] as const;
/** How a line turns corners. */
export const BENDS = ['sharp', 'rounded', 'curved'] as const;

export const NodeShapeSchema = z.enum([
  'rectangle',
  'rounded',
  'stadium',
  'subroutine',
  'cylinder',
  'circle',
  'double-circle',
  'asymmetric',
  'diamond',
  'hexagon',
  'parallelogram',
  'parallelogram-alt',
  'trapezoid',
  'trapezoid-alt',
  'document',
  'documents',
  'lined-document',
  'tagged-document',
  'processes',
  'lined-process',
  'divided-process',
  'tagged-process',
  'card',
  'internal-storage',
  'data-store',
  'stored-data',
  'horizontal-cylinder',
  'lined-cylinder',
  'bucket',
  'manual-input',
  'display',
  'delay',
  'loop-limit',
  'paper-tape',
  'triangle',
  'triangle-down',
  'cloud',
  'person',
  'browser',
  'console',
  'folder',
  'bang',
  'text',
  'comment',
  'comment-right',
  'comment-both',
  'start',
  'stop',
  'junction',
  'summary',
  'fork',
  'collate',
  'bolt',
  ...FIGURES,
  'unknown',
]);

/**
 * How a piece of metadata was obtained. Kept separate so the UI and transforms never present a
 * guess as a fact.
 */
export const ProvenanceSchema = z.enum(['source', 'deterministic', 'heuristic', 'ai', 'user']);

export const InferenceSchema = z.object({
  key: z.string().min(1),
  value: z.string(),
  confidence: z.number().min(0).max(1),
  provenance: ProvenanceSchema,
  reason: z.string(),
});

/** Icon names become file names, so nothing else is let through. */
export const ICON = /^[a-z0-9]+(?:-[a-z0-9]+)*:[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const NodeSchema = z.object({
  id: z.string().min(1),
  label: z.string(),
  shape: NodeShapeSchema,
  /** A picture chosen in the source, as pack and name: `ph:bell-duotone`. */
  icon: z.string().regex(ICON).optional(),
  motion: z.enum(NODE_MOTIONS).optional(),
  /** Where its middle was put by hand. Without one, FlowForge finds a place. */
  position: z.object({ x: z.number().int(), y: z.number().int() }).optional(),
  /** The size it was given by hand. It is never drawn too small for its label. */
  size: z
    .object({ width: z.number().int().positive(), height: z.number().int().positive() })
    .optional(),
  groupId: z.string().min(1).optional(),
  sourceRange: SourceRangeSchema.optional(),
  inferences: z.array(InferenceSchema).default([]),
});

export const ArrowHeadSchema = z.enum(['none', 'arrow', 'circle', 'cross']);

export const EdgeSchema = z.object({
  id: z.string().min(1),
  source: z.string().min(1),
  target: z.string().min(1),
  label: z.string().default(''),
  stroke: z.enum(['solid', 'dotted', 'thick', 'invisible']),
  arrowStart: ArrowHeadSchema,
  arrowEnd: ArrowHeadSchema,
  /** Without one, the line follows the look of the diagram. */
  bend: z.enum(BENDS).optional(),
  motion: z.enum(LINE_MOTIONS).optional(),
  sourceRange: SourceRangeSchema.optional(),
});

export const GroupSchema = z.object({
  id: z.string().min(1),
  label: z.string(),
  parentId: z.string().min(1).optional(),
  direction: DirectionSchema.optional(),
});

export const GraphModelSchema = z.object({
  version: z.literal(MODEL_VERSION),
  diagramType: z.literal('flowchart'),
  direction: DirectionSchema,
  nodes: z.array(NodeSchema),
  edges: z.array(EdgeSchema),
  groups: z.array(GroupSchema),
});

export type SourceRange = z.infer<typeof SourceRangeSchema>;
export type Direction = z.infer<typeof DirectionSchema>;
export type NodeShape = z.infer<typeof NodeShapeSchema>;
export type Figure = (typeof FIGURES)[number];
export type LineMotion = (typeof LINE_MOTIONS)[number];
export type NodeMotion = (typeof NODE_MOTIONS)[number];
export type Bend = (typeof BENDS)[number];
export type Provenance = z.infer<typeof ProvenanceSchema>;
export type Inference = z.infer<typeof InferenceSchema>;
export type GraphNode = z.infer<typeof NodeSchema>;
export type ArrowHead = z.infer<typeof ArrowHeadSchema>;
export type GraphEdge = z.infer<typeof EdgeSchema>;
export type GraphGroup = z.infer<typeof GroupSchema>;
export type GraphModel = z.infer<typeof GraphModelSchema>;
