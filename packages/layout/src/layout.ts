import type { ELK, ElkEdgeSection, ElkExtendedEdge, ElkLabel, ElkNode } from 'elkjs/lib/elk-api.js';

export type { ELK } from 'elkjs/lib/elk-api.js';
import {
  isSymbol,
  takesIcon,
  type Diagnostic,
  type Direction,
  type GraphModel,
  type GraphNode,
  type NodeShape,
} from '@flowforge/core';
import { isPlaced, layoutFree } from './free.js';
import { contentOffset, meetOutline, sizeAround } from './outline.js';
import type { Route } from './route.js';
import { estimateTextWidth, lineHeight, wrapText } from './text.js';
import type {
  Box,
  EdgeLayout,
  GroupLayout,
  LayoutResult,
  MeasureText,
  NodeLayout,
  Point,
  TextStyle,
} from './types.js';

export interface LayoutOptions {
  measureText?: MeasureText;
  nodeFont?: TextStyle;
  edgeLabelFont?: TextStyle;
  groupTitleFont?: TextStyle;
  /** Space between nodes in the same layer. Default 40. */
  nodeSpacing?: number;
  /** Space between layers. Default 64. */
  layerSpacing?: number;
  /** Labels wider than this wrap. Default 200. */
  maxLabelWidth?: number;
  /** Nodes that will draw an icon above their label; they get room for it. */
  iconNodeIds?: ReadonlySet<string>;
  /** Icon edge length in px. Default 32. */
  iconSize?: number;
  /**
   * ELK instance to use. Browsers pass one backed by a real Web Worker so layout never blocks the
   * page; Node and tests use the built-in in-process engine.
   */
  elk?: ELK;
}

export interface LayoutOutput {
  layout: LayoutResult;
  diagnostics: Diagnostic[];
}

const ELK_DIRECTION: Record<Direction, string> = {
  TB: 'DOWN',
  BT: 'UP',
  LR: 'RIGHT',
  RL: 'LEFT',
};

const PADDING_X = 16;
const PADDING_Y = 12;
const MIN_NODE = { width: 96, height: 44 };
const GROUP_PADDING = 20;
const ICON_GAP = 6;

let defaultElk: Promise<ELK> | undefined;

/**
 * ELK's plain API with its in-process engine, for Node and tests. Loaded lazily, so browsers that
 * pass their own `elk` (backed by a real worker, ADR-0008) never evaluate the engine on the main
 * thread. elk.bundled.js is not used: it tries to start a real Worker itself, and
 * elk-worker.min.js turns into a worker script when evaluated inside any worker.
 * Both files are CommonJS; Node and bundlers hand back different shapes, so all are accepted.
 */
function loadDefaultElk(): Promise<ELK> {
  defaultElk ??= (async () => {
    type Ctor<T> = new (...args: never[]) => T;
    const pick = <T>(mod: unknown, key?: string): Ctor<T> => {
      const m = mod as Record<string, unknown> & { default?: unknown };
      for (const candidate of [
        m,
        key && m[key],
        m.default,
        key && (m.default as Record<string, unknown> | undefined)?.[key],
      ]) {
        if (typeof candidate === 'function') return candidate as Ctor<T>;
      }
      throw new Error(
        'elkjs module shape not recognised; the elkjs package layout may have changed.',
      );
    };
    const Api = pick<ELK>(await import('elkjs/lib/elk-api.js'));
    const Engine = pick<unknown>(await import('elkjs/lib/elk-worker.min.js'), 'Worker');
    const ElkApi = Api as unknown as new (options: { workerFactory: () => unknown }) => ELK;
    return new ElkApi({ workerFactory: () => new (Engine as unknown as new () => unknown)() });
  })();
  return defaultElk;
}

/**
 * Computes positions, sizes, edge routes and label boxes for a model. Pure apart from awaiting
 * ELK: the same model and options always give the same geometry (ADR-0006).
 */
export async function layoutModel(
  model: GraphModel,
  options: LayoutOptions = {},
): Promise<LayoutOutput> {
  const measure = options.measureText ?? estimateTextWidth;
  const nodeFont = options.nodeFont ?? { fontSize: 14, fontWeight: 500 };
  const edgeFont = options.edgeLabelFont ?? { fontSize: 12, fontWeight: 400 };
  const titleFont = options.groupTitleFont ?? { fontSize: 12, fontWeight: 600 };
  const maxLabelWidth = options.maxLabelWidth ?? 200;
  const iconSize = options.iconSize ?? 32;
  const diagnostics: Diagnostic[] = [];

  const hasIcon = (node: GraphNode) =>
    takesIcon(node.shape) && options.iconNodeIds?.has(node.id) === true;

  const nodeLines = new Map<string, string[]>();
  const elkNodes = new Map<string, ElkNode>();
  for (const node of model.nodes) {
    const symbol = isSymbol(node.shape);
    if (symbol && node.label !== '' && node.label !== node.id) {
      diagnostics.push({
        severity: 'info',
        code: 'layout-label-hidden',
        message: `Node "${node.id}" is a ${node.shape} symbol, which has no room for its label "${node.label}". The label still shows when you point at it.`,
        elementId: node.id,
      });
    }
    const lines = symbol ? [] : wrapText(node.label, maxLabelWidth, nodeFont, measure);
    nodeLines.set(node.id, lines);
    const icon = hasIcon(node) ? iconSize : 0;
    const size = atLeast(node, nodeSize(node, lines, nodeFont, measure, icon, model.direction));
    elkNodes.set(node.id, { id: node.id, ...size });
  }

  const groupTitles = new Map<string, string[]>();
  const groupSizes = new Map<string, { width: number; height: number }>();
  const groupTops = new Map<string, number>();
  for (const group of model.groups) {
    const lines = wrapText(group.label, maxLabelWidth * 1.5, titleFont, measure);
    groupTitles.set(group.id, lines);
    const titleHeight = lines.length * lineHeight(titleFont) + 12;
    const titleWidth = Math.max(...lines.map((l) => measure(l, titleFont))) + GROUP_PADDING * 2;
    groupSizes.set(group.id, { width: titleWidth, height: titleHeight + GROUP_PADDING });
    groupTops.set(group.id, GROUP_PADDING + titleHeight);
    elkNodes.set(group.id, {
      id: group.id,
      layoutOptions: {
        'elk.padding': `[top=${GROUP_PADDING + titleHeight},left=${GROUP_PADDING},bottom=${GROUP_PADDING},right=${GROUP_PADDING}]`,
        'elk.nodeSize.constraints': 'MINIMUM_SIZE',
        'elk.nodeSize.minimum': `(${titleWidth}, ${titleHeight + GROUP_PADDING})`,
      },
      children: [],
    });
    if (group.direction !== undefined && group.direction !== model.direction) {
      diagnostics.push({
        severity: 'info',
        code: 'layout-group-direction-ignored',
        message: `Group "${group.id}" asks for direction ${group.direction}; the whole diagram is laid out ${model.direction} so edges between groups stay routable.`,
        elementId: group.id,
      });
    }
  }

  const root: ElkNode = {
    id: '__root__',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': ELK_DIRECTION[model.direction],
      'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
      'elk.edgeRouting': 'ORTHOGONAL',
      'elk.json.shapeCoords': 'ROOT',
      'elk.json.edgeCoords': 'ROOT',
      'elk.spacing.nodeNode': String(options.nodeSpacing ?? 40),
      'elk.layered.spacing.nodeNodeBetweenLayers': String(options.layerSpacing ?? 64),
      'elk.spacing.edgeNode': '20',
      'elk.spacing.edgeEdge': '12',
      'elk.spacing.edgeLabel': '6',
      'elk.layered.spacing.edgeNodeBetweenLayers': '20',
      'elk.edgeLabels.placement': 'CENTER',
      'elk.padding': '[top=24,left=24,bottom=24,right=24]',
    },
    children: [],
    edges: [],
  };

  const childrenOf = (id: string | undefined) => (id ? elkNodes.get(id)! : root).children!;
  // Groups first, in model order, so nested groups attach to parents that already exist.
  for (const group of model.groups) childrenOf(group.parentId).push(elkNodes.get(group.id)!);
  for (const node of model.nodes) childrenOf(node.groupId).push(elkNodes.get(node.id)!);

  const edgeLabelLines = new Map<string, string[]>();
  root.edges = model.edges.map((edge): ElkExtendedEdge => {
    const labels: ElkLabel[] = [];
    if (edge.label !== '') {
      const lines = wrapText(edge.label, maxLabelWidth * 0.75, edgeFont, measure);
      edgeLabelLines.set(edge.id, lines);
      labels.push({
        id: `${edge.id}__label`,
        text: edge.label,
        width: Math.max(...lines.map((l) => measure(l, edgeFont))) + 8,
        height: lines.length * lineHeight(edgeFont) + 4,
      });
    }
    return { id: edge.id, sources: [edge.source], targets: [edge.target], labels };
  });

  const arrange = async (): Promise<Arrangement> => {
    if (isPlaced(model)) {
      return layoutFree({
        model,
        nodeSizes: new Map(model.nodes.map((n) => [n.id, box(elkNodes.get(n.id)!)])),
        groupSizes,
        padding: { side: GROUP_PADDING, top: groupTops },
        labelSizes: new Map(root.edges!.flatMap((e) => e.labels!.map((l) => [e.id, box(l)]))),
        nodeSpacing: options.nodeSpacing ?? 40,
        layerSpacing: options.layerSpacing ?? 64,
      });
    }
    const elk = options.elk ?? (await loadDefaultElk());
    const result = await elk.layout(root);
    const boxes = new Map<string, Box>();
    const collect = (node: ElkNode) => {
      boxes.set(node.id, box(node));
      node.children?.forEach(collect);
    };
    collect(result);
    const routes = (result.edges ?? []).map(
      ({ id, sections, labels }) =>
        [
          id,
          {
            points: (sections ?? []).flatMap(sectionPoints),
            ...(labels?.[0] && { label: box(labels[0]) }),
          },
        ] as const,
    );
    return { ...box(result), boxes, routes: new Map(routes) };
  };
  const { boxes: placed, routes, width, height, origin } = await arrange();

  const nodes: Record<string, NodeLayout> = {};
  for (const node of model.nodes) {
    const nodeBox = rounded(placed.get(node.id)!);
    const offset = contentOffset(node.shape, nodeBox.height);
    nodes[node.id] = {
      ...nodeBox,
      lines: nodeLines.get(node.id)!,
      ...(hasIcon(node) && {
        icon: {
          x: round(nodeBox.x + (nodeBox.width - iconSize) / 2 + offset.x),
          // Icon and label are centred as one block, lower in a cylinder because of its rim.
          y: round(
            nodeBox.y +
              (nodeBox.height -
                (iconSize + ICON_GAP + nodeLines.get(node.id)!.length * lineHeight(nodeFont))) /
                2 +
              (node.shape === 'cylinder' ? 5 : offset.y),
          ),
          width: iconSize,
          height: iconSize,
        },
      }),
    };
  }

  const groups: Record<string, GroupLayout> = {};
  for (const group of model.groups) {
    const g = rounded(placed.get(group.id)!);
    const lines = groupTitles.get(group.id)!;
    groups[group.id] = {
      ...g,
      title: {
        x: g.x + GROUP_PADDING,
        y: g.y + 10,
        width: Math.max(...lines.map((l) => measure(l, titleFont))),
        height: lines.length * lineHeight(titleFont),
        lines,
      },
    };
  }

  const shapeOf = new Map(model.nodes.map((n) => [n.id, n.shape]));
  /** Moves both ends of a route from the nodes' boxes onto the shapes drawn inside them. */
  const meetShapes = (points: Point[], source: string, target: string) => {
    if (points.length < 2) return;
    const last = points.length - 1;
    const meet = (before: Point, end: Point, id: string) => {
      const shape = shapeOf.get(id);
      if (!shape) return end;
      const p = meetOutline(before, end, shape, nodes[id]!);
      return { x: round(p.x), y: round(p.y) };
    };
    const start = meet(points[1]!, points[0]!, source);
    points[last] = meet(points[last - 1]!, points[last]!, target);
    points[0] = start;
  };

  const edges: Record<string, EdgeLayout> = {};
  for (const edge of model.edges) {
    const route = routes.get(edge.id)!;
    const points = dedupe(route.points.map((p) => ({ x: round(p.x), y: round(p.y) })));
    meetShapes(points, edge.source, edge.target);
    const { label } = route;
    edges[edge.id] = {
      points,
      ...(label && {
        label: {
          ...rounded(label),
          lines: edgeLabelLines.get(edge.id)!,
        },
      }),
    };
  }

  return {
    layout: {
      width: round(width),
      height: round(height),
      ...(origin && { origin }),
      nodes,
      edges,
      groups,
    },
    diagnostics,
  };
}

interface Arrangement {
  width: number;
  height: number;
  origin?: Point;
  /** Nodes and groups. */
  boxes: ReadonlyMap<string, Box>;
  routes: ReadonlyMap<string, Route>;
}

/** The size a node was given, unless its label needs more room. */
function atLeast({ shape, size }: GraphNode, needed: { width: number; height: number }) {
  if (!size || isSymbol(shape)) return needed;
  const width = Math.max(size.width, needed.width);
  const height = Math.max(size.height, needed.height);
  if (shape !== 'circle' && shape !== 'double-circle') return { width, height };
  const side = Math.max(width, height);
  return { width: side, height: side };
}

function nodeSize(
  node: GraphNode,
  lines: string[],
  font: TextStyle,
  measure: MeasureText,
  /** Side of the icon above the label, or 0. The shape is sized to hold both, never to squeeze. */
  icon: number,
  direction: Direction,
): { width: number; height: number } {
  const textWidth = Math.max(icon, ...lines.map((l) => measure(l, font)));
  const textHeight = lines.length * lineHeight(font) + (icon && icon + ICON_GAP);
  const width = Math.max(MIN_NODE.width, textWidth + PADDING_X * 2);
  const height = Math.max(MIN_NODE.height, textHeight + PADDING_Y * 2);
  const sized = sizeAround(node.shape, { width, height, textWidth }, direction);
  return sized ?? scaleForShape(node.shape, width, height, textWidth, textHeight);
}

/** Shapes whose drawable interior is smaller than their box need a larger box for the text. */
function scaleForShape(
  shape: NodeShape,
  width: number,
  height: number,
  textWidth: number,
  textHeight: number,
): { width: number; height: number } {
  switch (shape) {
    case 'circle':
    case 'double-circle': {
      // Text box inscribed in the circle: diameter = diagonal of the text box plus padding.
      const d = Math.ceil(
        Math.hypot(textWidth, textHeight) + (shape === 'double-circle' ? 28 : 20),
      );
      return { width: Math.max(d, 56), height: Math.max(d, 56) };
    }
    case 'diamond':
      // A rhombus fits a centred rectangle of half its width and height.
      return {
        width: Math.ceil(textWidth * 2 + 24),
        height: Math.ceil(Math.max(textHeight * 2 + 16, 64)),
      };
    case 'hexagon':
    case 'parallelogram':
    case 'parallelogram-alt':
    case 'trapezoid':
    case 'trapezoid-alt':
    case 'asymmetric':
      return { width: width + Math.ceil(height / 2), height };
    case 'cylinder':
      return { width, height: height + 16 };
    case 'stadium':
      return { width: width + Math.ceil(height / 2), height };
    case 'subroutine':
      return { width: width + 16, height };
    default:
      return { width, height };
  }
}

function sectionPoints(section: ElkEdgeSection): Point[] {
  return [section.startPoint, ...(section.bendPoints ?? []), section.endPoint].map((p) => ({
    x: round(p.x),
    y: round(p.y),
  }));
}

function dedupe(points: Point[]): Point[] {
  return points.filter((p, i) => i === 0 || p.x !== points[i - 1]!.x || p.y !== points[i - 1]!.y);
}

const rounded = ({ x, y, width, height }: Box): Box => ({
  x: round(x),
  y: round(y),
  width: round(width),
  height: round(height),
});

function box(node: Partial<Box>): Box {
  return {
    x: round(node.x ?? 0),
    y: round(node.y ?? 0),
    width: round(node.width ?? 0),
    height: round(node.height ?? 0),
  };
}

/** Two decimals: removes float noise like 58.666666 so output is stable and compact. */
function round(value: number): number {
  return Math.round(value * 100) / 100;
}
