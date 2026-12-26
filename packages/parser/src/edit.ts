import type {
  Bend,
  Diagnostic,
  GraphEdge,
  GraphModel,
  GraphNode,
  LineMotion,
  NodeMotion,
  NodeShape,
} from '@flowforge/core';
import {
  arrowText,
  declaration,
  edgeSettings,
  freeEdgeId,
  isSafeId,
  nodeClasses,
  positionClass,
  sizeClass,
  toMermaid,
} from './emit.js';
import type { ParseResult } from './parse.js';

/** How a connection looks. */
export interface LineStyle {
  stroke?: GraphEdge['stroke'];
  arrowStart?: GraphEdge['arrowStart'];
  arrowEnd?: GraphEdge['arrowEnd'];
  /** `auto` follows the look of the diagram. */
  bend?: Bend | 'auto';
  motion?: LineMotion | 'none';
}

export type Position = NonNullable<GraphNode['position']>;
export type Size = NonNullable<GraphNode['size']>;

/** One change to a diagram, as made by hand on a canvas. */
export type Edit =
  /**
   * Puts nodes somewhere, or gives them a size. `null` leaves it to FlowForge again. Nodes that
   * are not in the diagram are passed over.
   */
  | {
      type: 'place';
      nodes: Readonly<Record<string, { position?: Position | null; size?: Size | null }>>;
    }
  /** Adds copies, or something from another diagram. A group that is not here is left out. */
  | { type: 'add'; nodes: readonly GraphNode[]; edges: readonly GraphEdge[] }
  | {
      type: 'add-node';
      id: string;
      label: string;
      shape: NodeShape;
      icon?: string;
      groupId?: string;
      position?: Position;
      /** Also draw a line from this node to the new one. */
      from?: string;
      line?: LineStyle;
    }
  | { type: 'connect'; source: string; target: string; line?: LineStyle }
  | {
      type: 'set-node';
      id: string;
      label?: string;
      shape?: NodeShape;
      /** `auto` lets FlowForge choose. */
      icon?: string;
      motion?: NodeMotion | 'none';
    }
  | ({ type: 'set-edge'; id: string; label?: string } & LineStyle)
  | { type: 'move-node'; id: string; groupId?: string }
  | { type: 'remove-node'; id: string }
  | { type: 'remove-edge'; id: string };

export type EditResult =
  | {
      ok: true;
      source: string;
      /** The text was written again from the model, so comments, styles and layout of the text went. */
      rewritten: boolean;
      /** What the new text describes. Changing a node or connection keeps its place in the list. */
      model: GraphModel;
    }
  | { ok: false; diagnostics: Diagnostic[] };

/** Text attempts per edit before writing the whole diagram again. */
const MAX_ATTEMPTS = 16;

/**
 * Makes one change in Mermaid text, touching as little of it as possible. Text is never trusted to
 * mean what it seems to: every attempt is parsed, and only accepted when the result is exactly the
 * old diagram with the change made. When no small edit works, the diagram is written again.
 * Several changes are made in order, and either all of them are or none.
 */
export async function editSource(
  source: string,
  edit: Edit | readonly [Edit, ...Edit[]],
  parse: (source: string) => Promise<ParseResult>,
): Promise<EditResult> {
  if (!isList(edit)) return editOnce(source, edit, parse);
  let result = await editOnce(source, edit[0], parse);
  for (const next of edit.slice(1)) {
    if (!result.ok) return result;
    const { rewritten } = result;
    result = await editOnce(result.source, next, parse);
    if (result.ok) result = { ...result, rewritten: result.rewritten || rewritten };
  }
  return result;
}

const isList = (edit: Edit | readonly [Edit, ...Edit[]]): edit is readonly [Edit, ...Edit[]] =>
  Array.isArray(edit);

async function editOnce(
  source: string,
  edit: Edit,
  parse: (source: string) => Promise<ParseResult>,
): Promise<EditResult> {
  const text = /\S/.test(source) ? source.replace(/\n*$/, '\n') : 'flowchart LR\n';
  const before = await parse(text);
  if (!before.ok) return before;
  const wanted = applyEdit(before.model, edit);
  if (typeof wanted === 'string') return failure(wanted);
  const target = fingerprint(wanted);
  const works = async (attempt: string) => {
    const result = await parse(attempt);
    return result.ok && fingerprint(result.model) === target ? result.model : undefined;
  };

  if (edit.type === 'remove-node') {
    const small = await removeNode(text, before.model, edit.id, parse);
    const model = small === undefined ? undefined : await works(small);
    if (model) return { ok: true, source: small!, rewritten: false, model };
  } else {
    for (const attempt of attempts(text, before.model, wanted, edit).slice(0, MAX_ATTEMPTS)) {
      const model = await works(attempt);
      if (model) return { ok: true, source: attempt, rewritten: false, model };
    }
  }
  const whole = toMermaid(wanted);
  if (!whole.ok) return whole;
  const model = await works(whole.source);
  if (model) return { ok: true, source: whole.source, rewritten: true, model };
  return failure('Mermaid has no way to write this change.');
}

const failure = (message: string): EditResult => ({
  ok: false,
  diagnostics: [{ severity: 'error', code: 'edit-failed', message }],
});

/** The same thing with some properties changed, where `auto` and `none` take one away. */
function restyled<T extends GraphNode | GraphEdge>(thing: T, change: object): T {
  const cleared = ([key, value]: [string, unknown]) =>
    ((key === 'icon' || key === 'bend') && value === 'auto') ||
    (key === 'motion' && value === 'none');
  const entries = Object.entries({ ...thing, ...change });
  return Object.fromEntries(entries.filter((entry) => !cleared(entry))) as T;
}

const newEdge = (source: string, target: string, line: LineStyle = {}): GraphEdge =>
  restyled(
    {
      id: 'new',
      source,
      target,
      label: '',
      stroke: 'solid',
      arrowStart: 'none',
      arrowEnd: 'arrow',
    },
    line,
  );

/** The model with the change made, or why it cannot be. */
function applyEdit(model: GraphModel, edit: Edit): GraphModel | string {
  const nodeExists = (id: string) => model.nodes.some((n) => n.id === id);
  const groupExists = (id: string) => model.groups.some((g) => g.id === id);
  const connected = (source: string, target: string, line?: LineStyle) => [
    ...model.edges,
    newEdge(source, target, line),
  ];
  switch (edit.type) {
    case 'place': {
      return {
        ...model,
        nodes: model.nodes.map((n) => {
          const to = edit.nodes[n.id];
          if (!to) return n;
          const entries = Object.entries({ ...n, ...to });
          return Object.fromEntries(entries.filter(([, v]) => v !== null)) as GraphNode;
        }),
      };
    }
    case 'add': {
      const bad = edit.nodes.find((n) => !isSafeId(n.id) || nodeExists(n.id) || groupExists(n.id));
      if (bad) return `"${bad.id}" cannot be used as an id here.`;
      const nodes = edit.nodes.map(({ groupId, ...n }) =>
        groupId !== undefined && groupExists(groupId) ? { ...n, groupId } : n,
      );
      return {
        ...model,
        nodes: [...model.nodes, ...nodes],
        edges: [...model.edges, ...edit.edges],
      };
    }
    case 'add-node': {
      const { id, label, shape, icon, groupId, from, position } = edit;
      if (!isSafeId(id)) return `"${id}" cannot be used as an id.`;
      if (nodeExists(id) || groupExists(id)) return `"${id}" is already in the diagram.`;
      if (groupId !== undefined && !groupExists(groupId)) return `There is no group "${groupId}".`;
      if (from !== undefined && !nodeExists(from)) return `There is no node "${from}".`;
      const node = {
        id,
        label,
        shape,
        inferences: [],
        ...(icon !== undefined && { icon }),
        ...(position && { position }),
        ...(groupId !== undefined && { groupId }),
      };
      return {
        ...model,
        nodes: [...model.nodes, node],
        edges: from === undefined ? model.edges : connected(from, id, edit.line),
      };
    }
    case 'connect':
      if (!nodeExists(edit.source) || !nodeExists(edit.target)) return 'Both ends must exist.';
      return { ...model, edges: connected(edit.source, edit.target, edit.line) };
    case 'set-edge': {
      const { type: _type, ...change } = edit;
      if (!model.edges.some((e) => e.id === edit.id)) return `There is no connection "${edit.id}".`;
      return {
        ...model,
        edges: model.edges.map((e) => (e.id === edit.id ? restyled(e, change) : e)),
      };
    }
    case 'remove-edge':
      if (!model.edges.some((e) => e.id === edit.id)) return `There is no connection "${edit.id}".`;
      return { ...model, edges: model.edges.filter((e) => e.id !== edit.id) };
  }
  if (!nodeExists(edit.id)) return `There is no node "${edit.id}".`;
  switch (edit.type) {
    case 'set-node': {
      const { type: _type, ...change } = edit;
      return {
        ...model,
        nodes: model.nodes.map((n) => (n.id === edit.id ? restyled(n, change) : n)),
      };
    }
    case 'move-node': {
      const { groupId } = edit;
      if (groupId !== undefined && !groupExists(groupId)) return `There is no group "${groupId}".`;
      return withoutEmptyGroups({
        ...model,
        nodes: model.nodes.map((n) => {
          if (n.id !== edit.id) return n;
          const { groupId: _old, ...rest } = n;
          return groupId === undefined ? rest : { ...rest, groupId };
        }),
      });
    }
    case 'remove-node':
      return withoutEmptyGroups({
        ...model,
        nodes: model.nodes.filter((n) => n.id !== edit.id),
        edges: model.edges.filter((e) => e.source !== edit.id && e.target !== edit.id),
      });
  }
}

/** Mermaid turns a group with nothing in it into a plain box, so it goes with its last node. */
function withoutEmptyGroups(model: GraphModel): GraphModel {
  const groups = model.groups.filter(
    (g) =>
      model.nodes.some((n) => n.groupId === g.id) || model.groups.some((c) => c.parentId === g.id),
  );
  if (groups.length === model.groups.length) return model;
  const kept = new Set([...groups, ...model.nodes].map((x) => x.id));
  return withoutEmptyGroups({
    ...model,
    groups,
    edges: model.edges.filter((e) => kept.has(e.source) && kept.has(e.target)),
  });
}

/** What a diagram says, without the order it says it in or the ids Mermaid makes up for edges. */
function fingerprint({ direction, nodes, edges, groups }: GraphModel): string {
  const sorted = (rows: unknown[][]) => rows.map((row) => JSON.stringify(row)).sort();
  return JSON.stringify([
    direction,
    sorted(
      nodes.map((n) => [
        ...[n.id, n.label, n.shape, n.groupId, n.icon, n.motion],
        ...[n.position?.x, n.position?.y, n.size?.width, n.size?.height],
      ]),
    ),
    sorted(
      edges.map((e) => [
        ...[e.source, e.target, e.label, e.stroke],
        ...[e.arrowStart, e.arrowEnd, e.bend, e.motion],
      ]),
    ),
    sorted(groups.map((g) => [g.id, g.label, g.parentId, g.direction])),
  ]);
}

interface Token {
  id: string;
  start: number;
  /** After the id and, if it has one, its shape and label. */
  end: number;
  declared: boolean;
}

const CLOSERS: [string, string[]][] = [
  ['@{', ['}']],
  ['(((', [')))']],
  ['((', ['))']],
  ['([', ['])']],
  ['(', [')']],
  ['[[', [']]']],
  ['[(', [')]']],
  ['[/', ['/]', '\\]']],
  ['[\\', ['\\]', '/]']],
  ['[', [']']],
  ['{{', ['}}']],
  ['{', ['}']],
  ['>', [']']],
];

/**
 * The node ids in Mermaid text, and the same text with everything that is only wording (labels,
 * strings, comments) blanked out. A rough reading: `editSource` checks everything built on it.
 */
function scan(text: string): { tokens: Token[]; bare: string } {
  const tokens: Token[] = [];
  let bare = '';
  const blankTo = (end: number) => {
    bare += text.slice(bare.length, end).replace(/[^\n]/g, ' ');
  };
  const after = (needle: string, from: number) => {
    const at = text.indexOf(needle, from);
    return at < 0 ? text.length : at + needle.length;
  };
  /** Where a bracket opened at `from` ends, ignoring brackets inside quotes. */
  const closing = (closers: string[], from: number) => {
    for (let i = from; i < text.length; i++) {
      if (text[i] === '"') i = after('"', i + 1) - 1;
      const closer = closers.find((c) => text.startsWith(c, i));
      if (closer) return i + closer.length;
    }
    return text.length;
  };
  while (bare.length < text.length) {
    const i = bare.length;
    if (text.startsWith('%%', i)) blankTo(after('\n', i) - 1 || text.length);
    else if (text[i] === '"') blankTo(after('"', i + 1));
    else if (text[i] === '|') blankTo(after('|', i + 1));
    else {
      const id = /^[A-Za-z0-9_](?:[A-Za-z0-9_]|-(?=[A-Za-z0-9_]))*/.exec(
        text.slice(i, i + 200),
      )?.[0];
      if (!id) {
        bare += text[i];
        continue;
      }
      bare += id;
      const bracket = CLOSERS.find(([open]) => text.startsWith(open, i + id.length));
      const end = bracket ? closing(bracket[1], i + id.length + bracket[0].length) : i + id.length;
      blankTo(end);
      tokens.push({ id, start: i, end, declared: bracket !== undefined });
    }
  }
  return { tokens, bare };
}

const ARROW = /(?:[\w-]+@)?(?:<|\b[ox](?=[-=]))?(?:--+|==+|-\.+-|~~~+)(?:>|[ox](?![\w]))?/g;

const splice = (text: string, start: number, end: number, insert: string) =>
  text.slice(0, start) + insert + text.slice(end);

const lineStart = (text: string, at: number) => text.lastIndexOf('\n', at - 1) + 1;
const indentAt = (text: string, at: number) => /^[ \t]*/.exec(text.slice(lineStart(text, at)))![0];

/** The classes FlowForge uses for what Mermaid has no syntax for. */
const OURS = '(?:(?:shape|motion)-[a-z-]+|(?:at|size)-m?\\d+-m?\\d+)';

/** The text without the lines where FlowForge keeps settings of one node or connection. */
function withoutSettings(text: string, id: string, isEdge: boolean): string {
  const settings = isEdge ? `|${id}@\\{[^{}\\n]*\\}` : '';
  const own = `^[ \\t]*(?:class ${id} ${OURS}${settings})[ \\t]*;?[ \\t]*(?:\\n|$)`;
  return text.replace(new RegExp(own, 'gm'), '');
}
const withLines = (text: string, lines: string[]) =>
  text.replace(/\n*$/, '\n') + lines.map((line) => `  ${line}\n`).join('');

const nameFor = (text: string, edge: GraphEdge) =>
  edgeSettings(edge, 'x').length > 0
    ? freeEdgeId((name) => new RegExp(`\\b${name}\\b`).test(text))
    : '';

/** Statements that draw a new connection to `to`, which may be a whole declaration. */
function edgeLines(text: string, to: string, edge: GraphEdge): string[] {
  const id = nameFor(text, edge);
  const statement = `${edge.source} ${id && `${id}@`}${arrowText(edge)} ${to}`;
  return [statement, ...(id ? edgeSettings(edge, id) : [])];
}

/** Small edits that may do it, likeliest first. */
function attempts(text: string, before: GraphModel, wanted: GraphModel, edit: Edit): string[] {
  switch (edit.type) {
    case 'place':
      return [
        placed(
          text,
          Object.fromEntries(
            Object.entries(edit.nodes).filter(([id]) => before.nodes.some((n) => n.id === id)),
          ),
        ),
      ];
    case 'add': {
      const added = wanted.nodes.slice(before.nodes.length);
      let next = withLines(
        text,
        added.filter((n) => n.groupId === undefined).map((n) => declaration(n)),
      );
      for (const node of added) {
        if (node.groupId === undefined) continue;
        const inside = intoGroup(next, node.groupId, declaration(node))[0];
        if (inside === undefined) return [];
        next = inside;
      }
      next = withLines(next, added.flatMap(nodeClasses));
      for (const edge of edit.edges) next = withLines(next, edgeLines(next, edge.target, edge));
      return [next];
    }
    case 'add-node': {
      const node = declaration(edit);
      const { from, id, line, groupId } = edit;
      const drawn = (to: string) =>
        from === undefined ? [] : edgeLines(text, to, newEdge(from, id, line));
      if (groupId === undefined) {
        return [
          withLines(text, [...(from === undefined ? [node] : drawn(node)), ...nodeClasses(edit)]),
        ];
      }
      return intoGroup(text, groupId, node).map((t) =>
        withLines(t, [...drawn(id), ...nodeClasses(edit)]),
      );
    }
    case 'connect': {
      const edge = newEdge(edit.source, edit.target, edit.line);
      return [withLines(text, edgeLines(text, edit.target, edge))];
    }
    case 'move-node': {
      const { taken, statement } = withoutOwnLine(text, edit.id);
      if (edit.groupId === undefined) return statement ? [withLines(taken, [statement])] : [];
      return [
        ...(statement ? intoGroup(taken, edit.groupId, statement) : []),
        ...intoGroup(text, edit.groupId, edit.id),
      ];
    }
    case 'set-node': {
      const node = wanted.nodes.find((n) => n.id === edit.id)!;
      const words = declaration(node);
      const base = withoutSettings(text, edit.id, false);
      const own = scan(base).tokens.filter((t) => t.id === edit.id);
      const replace = (t: Token) => {
        const inline = new RegExp(`^:::${OURS}`).exec(base.slice(t.end))?.[0] ?? '';
        return splice(base, t.start, t.end + inline.length, words);
      };
      return [
        // A figure or a motion alone does not touch how the node is written.
        ...(edit.label === undefined && edit.icon === undefined ? [base] : []),
        // Mermaid uses the last declaration, so try that one first.
        ...own
          .filter((t) => t.declared)
          .reverse()
          .map(replace),
        ...own.slice(0, 1).map(replace),
        withLines(base, [words]),
      ].map((t) => withLines(t, nodeClasses(node)));
    }
    case 'set-edge': {
      const edge = wanted.edges.find((e) => e.id === edit.id)!;
      return arrowsNear(text, before, edit.id).map(({ start, end, name }) => {
        const id = name || nameFor(text, edge);
        const drawn = splice(text, start, end, (id && `${id}@`) + arrowText(edge));
        return id ? withLines(withoutSettings(drawn, id, true), edgeSettings(edge, id)) : drawn;
      });
    }
    case 'remove-edge':
      return arrowsNear(text, before, edit.id).flatMap(({ start, end, name }) =>
        [
          cut(text, start, end, [true, true]),
          cut(text, start, end, [true, false]),
          cut(text, start, end, [false, true]),
          cut(text, start, end, [false, false]),
        ].map((rest) => (name ? withoutSettings(rest, name, true) : rest)),
      );
    case 'remove-node':
      return [];
  }
}

/** Writes positions and sizes, each on the line where it already was. */
function placed(
  source: string,
  nodes: Readonly<Record<string, { position?: Position | null; size?: Size | null }>>,
): string {
  let text = source;
  const write = (id: string, kind: 'at' | 'size', name: string | undefined) => {
    const line = new RegExp(
      `^[ \\t]*class ${id} ${kind}-m?\\d+-m?\\d+[ \\t]*;?[ \\t]*(?:\\n|$)`,
      'gm',
    );
    let written = false;
    text = text.replace(line, () => {
      if (written || name === undefined) return '';
      written = true;
      return `  class ${id} ${name}\n`;
    });
    if (!written && name !== undefined) text = withLines(text, [`class ${id} ${name}`]);
  };
  for (const [id, { position, size }] of Object.entries(nodes)) {
    if (position !== undefined) write(id, 'at', position ? positionClass(position) : undefined);
    if (size !== undefined) write(id, 'size', size ? sizeClass(size) : undefined);
  }
  return text;
}

/** Takes out the lines that only mention one node, and gives back the one that describes it. */
function withoutOwnLine(text: string, id: string): { taken: string; statement?: string } {
  let taken = text;
  let statement: string | undefined;
  for (const token of scan(text)
    .tokens.filter((t) => t.id === id)
    .reverse()) {
    const from = lineStart(taken, token.start);
    const newline = taken.indexOf('\n', token.end);
    const to = newline < 0 ? taken.length : newline;
    const line = taken.slice(from, to).trim();
    const rest = line.slice(token.end - token.start);
    if (!line.startsWith(id) || !/^(?::::[\w-]+)?\s*;?$/.test(rest)) continue;
    if (statement === undefined || token.declared) statement = line;
    taken = taken.slice(0, from) + taken.slice(to + 1);
  }
  return { taken, ...(statement !== undefined && { statement }) };
}

/** Arrows with their labels, the one most likely to be this edge first. */
function arrowsNear(text: string, model: GraphModel, edgeId: string) {
  const { bare } = scan(text);
  const index = model.edges.findIndex((e) => e.id === edgeId);
  return [...bare.matchAll(ARROW)]
    .map((match, i) => {
      const start = match.index;
      const plain = start + match[0].length;
      const label = /^[ \t]*\|[^|]*\|/.exec(text.slice(plain))?.[0] ?? '';
      const name = /^([\w-]+)@/.exec(match[0])?.[1] ?? '';
      return { start, end: plain + label.length, name, distance: Math.abs(i - index) };
    })
    .sort((a, b) => a.distance - b.distance);
}

/**
 * Takes an arrow out of its line and keeps what stood on either side. `tidy` drops a side
 * that is only an id used elsewhere; that can move a node to another group, so it may be wrong.
 */
function cut(text: string, start: number, end: number, tidy: [boolean, boolean]): string {
  const from = lineStart(text, start);
  const newline = text.indexOf('\n', end);
  const to = newline < 0 ? text.length : newline;
  const rest = text.slice(0, from) + text.slice(to);
  const elsewhere = new Set(scan(rest).tokens.map((t) => t.id));
  const indent = indentAt(text, start);
  const sides = [text.slice(from, start), text.slice(end, to)]
    .map((side) => side.trim().replace(/;$/, ''))
    .filter((side, i) => side !== '' && !(tidy[i] && elsewhere.has(side)))
    .map((side) => indent + side);
  return sides.length > 0
    ? text.slice(0, from) + sides.join('\n') + text.slice(to)
    : text.slice(0, from) + text.slice(to + 1);
}

/** Writes a line at the end of a group. */
function intoGroup(text: string, groupId: string, statement: string): string[] {
  const { bare } = scan(text);
  const lines = bare.split('\n');
  let offset = 0;
  let depth = 0;
  let inside = false;
  for (const line of lines) {
    const opened = /^\s*subgraph\s+(\S+)/.exec(line);
    if (opened) {
      if (inside) depth++;
      else inside = opened[1] === groupId;
    } else if (inside && /^\s*end\s*;?\s*$/.test(line)) {
      if (depth === 0) {
        return [splice(text, offset, offset, `${indentAt(text, offset)}  ${statement}\n`)];
      }
      depth--;
    }
    offset += line.length + 1;
  }
  return [];
}

/** Takes out the node's connections one at a time, then the lines that only spoke about it. */
async function removeNode(
  source: string,
  model: GraphModel,
  id: string,
  parse: (source: string) => Promise<ParseResult>,
): Promise<string | undefined> {
  let text = source;
  const touching = model.edges.filter((e) => e.source === id || e.target === id).length;
  if (touching > 3 * MAX_ATTEMPTS) return undefined;
  for (let i = 0; i < touching; i++) {
    const now = await parse(text);
    if (!now.ok) return undefined;
    const edge = now.model.edges.find((e) => e.source === id || e.target === id);
    if (!edge) break;
    const next = await editSource(text, { type: 'remove-edge', id: edge.id }, parse);
    if (!next.ok || next.rewritten) return undefined;
    text = next.source;
  }
  const { tokens, bare } = scan(text);
  const about = new RegExp(`^\\s*(?:(?:style|click|class)\\s+)?${id}(?=\\s|;|:::|$)`);
  const alone = new RegExp(`^\\s*${id}(?::::\\w+)?\\s*;?\\s*$`);
  for (const token of tokens.filter((t) => t.id === id).reverse()) {
    const from = lineStart(text, token.start);
    const newline = text.indexOf('\n', token.end);
    const to = newline < 0 ? text.length : newline;
    const line = bare.slice(from, to).replace(/\n/g, ' ');
    if (alone.test(line) || (about.test(line) && /^\s*(?:style|click|class)\s/.test(line))) {
      text = text.slice(0, from) + text.slice(to + 1);
    }
  }
  return text;
}
