import {
  isSymbol,
  takesIcon,
  type LineMotion,
  type NodeMotion,
  type NodeShape,
} from '@flowforge/core';
import { editSource, isSafeId, parse, type Edit, type LineStyle } from '@flowforge/parser';
import type { Point } from '@flowforge/layout';
import { toast } from 'sonner';
import { pins, toSource } from './placing';
import { useEditor } from './store';

/** Text that only exists in the source, which writing the diagram again would lose. */
const ONLY_IN_TEXT = /%%|:::|^\s*(?:style|classDef|class|linkStyle|click)\s/m;

/** Lines FlowForge writes itself, and keeps when it writes the diagram again. */
const OURS = /^\s*class\s+[\w-]+\s+(?:(?:shape|motion)-[a-z-]+|(?:at|size)-m?\d+-m?\d+)\s*;?\s*$/gm;

/** One change, or several that are one step to undo. */
type Change = Edit | readonly [Edit, ...Edit[]];

/** One at a time, so quick clicks build on each other instead of on the same text. */
let queue: Promise<unknown> = Promise.resolve();

/**
 * Changes the diagram by changing its Mermaid source, the only place it is stored. Resolves with
 * whether it worked. Every change is one undo step.
 */
export function change(make: Change | ((source: string) => Change)): Promise<boolean> {
  if (useEditor.getState().chart !== undefined) {
    toast.message('This chart is changed under Source.', {
      description: 'Shapes, lines and icons are for flowcharts.',
    });
    return Promise.resolve(false);
  }
  const run = async () => {
    for (;;) {
      const { source } = useEditor.getState();
      const edit = typeof make === 'function' ? make(source) : make;
      const result = await editSource(source, edit, parse);
      // The text changed while this was worked out, so work it out again.
      if (useEditor.getState().source !== source) continue;
      if (!result.ok) {
        const problem = result.diagnostics[0];
        toast.error(
          problem?.code === 'edit-failed'
            ? problem.message
            : 'Fix the error in the source first, then change the diagram.',
        );
        return false;
      }
      const { applyEdit, model, selectedEdgeId, selectEdge } = useEditor.getState();
      applyEdit(result.source);
      if ('type' in edit && edit.type === 'set-edge' && selectedEdgeId === edit.id) {
        // Bending or animating a connection gives it a name, so follow it to stay selected.
        const at = model?.edges.findIndex((e) => e.id === edit.id) ?? -1;
        const id = result.model.edges[at]?.id;
        if (id !== undefined && id !== edit.id) selectEdge(id);
      }
      if (result.rewritten && ONLY_IN_TEXT.test(source.replace(OURS, ''))) {
        toast.message('The source was written again to make this change', {
          description: 'Comments and Mermaid styles were left out. Undo brings them back.',
        });
      }
      return true;
    }
  };
  const result = queue.then(run, run);
  queue = result.catch(() => undefined);
  return result;
}

/** A short, readable id that the text does not use yet: "Azure SQL" becomes `azure_sql`. */
export function newId(label: string, source: string): string {
  const words = label
    .normalize('NFKD')
    .toLowerCase()
    .match(/[a-z0-9]+/g);
  const base = words?.join('_').slice(0, 32) || 'node';
  const free = (id: string) => isSafeId(id) && !new RegExp(`\\b${id}\\b`).test(source);
  for (let n = 1; ; n++) {
    const id = n === 1 ? base : `${base}_${n}`;
    if (free(id)) return id;
  }
}

/** Something in the library: a thing to add, or a way to change what is there. */
export interface Item {
  type: 'node';
  label: string;
  shape: NodeShape;
  icon?: string;
}
export type LibraryItem =
  | Item
  | { type: 'line'; line: LineStyle }
  | { type: 'line-motion'; motion: LineMotion | 'none' }
  | { type: 'node-motion'; motion: NodeMotion | 'none' }
  /** A whole new diagram. */
  | { type: 'chart'; name: string; source: string };

interface Place {
  /** Draw an arrow from this node. */
  from?: string | undefined;
  groupId?: string | undefined;
  /** How to draw it. */
  line?: LineStyle | undefined;
  /** Where its middle goes in the drawing. Without one, FlowForge finds a place. */
  at?: Point | undefined;
}

export const STEP: Item = { type: 'node', label: 'Step', shape: 'rectangle' };

/** Adds a node and selects it. `name` opens its label for typing. */
export async function insert(
  { label, shape, icon }: Item,
  { from, groupId, line, at }: Place = {},
  name = false,
): Promise<string | undefined> {
  let id = '';
  const done = await change((source) => {
    id = newId(label, source);
    const { model, layout } = useEditor.getState();
    const placed = at && model && layout ? { at, model, layout } : undefined;
    const node: Edit = {
      type: 'add-node',
      id,
      label,
      shape,
      ...(icon !== undefined && { icon }),
      ...(from !== undefined && { from }),
      ...(line && { line }),
      ...(groupId !== undefined && { groupId }),
      ...(placed && { position: toSource(placed.layout, placed.at) }),
    };
    return placed ? [pins(placed.model, placed.layout), node] : node;
  });
  if (!done) return undefined;
  const { select, startRename } = useEditor.getState();
  select(id);
  if (name && !isSymbol(shape)) startRename(id);
  return id;
}

interface Target {
  nodeId?: string | undefined;
  edgeId?: string | undefined;
  groupId?: string | undefined;
  /** Where in the drawing it was dropped. */
  at?: Point | undefined;
}

/**
 * Puts a general icon on a node that is already there. A logo is a component of its own, so it
 * becomes a new node instead.
 */
function iconChange(item: LibraryItem, nodeId: string | undefined): Edit | undefined {
  if (item.type !== 'node' || !item.icon?.startsWith('ph:')) return undefined;
  const node = useEditor.getState().model?.nodes.find((n) => n.id === nodeId);
  return node && takesIcon(node.shape)
    ? { type: 'set-node', id: node.id, icon: item.icon }
    : undefined;
}

/** Puts a library item to use on whatever it was dropped on, or on what is selected. */
export async function place(
  item: LibraryItem,
  { nodeId, edgeId, groupId, at }: Target,
): Promise<void> {
  if (item.type === 'chart') return useEditor.getState().openSource(item.name, item.source);
  const icon = iconChange(item, nodeId);
  if (icon) return void (await change(icon));
  switch (item.type) {
    case 'node':
      // Dropped on a node: it comes after that node.
      await insert(
        item,
        { from: nodeId, groupId, at: nodeId === undefined ? at : undefined },
        item.icon === undefined && (item.shape !== 'rectangle' || item.label === STEP.label),
      );
      return;
    case 'line':
    case 'line-motion': {
      const line = item.type === 'line' ? item.line : { motion: item.motion };
      if (edgeId !== undefined) {
        await change({ type: 'set-edge', id: edgeId, ...line });
      } else if (nodeId !== undefined) {
        await insert(STEP, { from: nodeId, groupId, line }, true);
      } else if (item.type === 'line') {
        const from = await insert(STEP, { groupId, at });
        if (from !== undefined) await insert(STEP, { from, groupId, line });
      } else toast.message('Choose a connection first, then how it moves.');
      return;
    }
    case 'node-motion':
      if (nodeId === undefined) toast.message('Choose a node first, then how it moves.');
      else await change({ type: 'set-node', id: nodeId, motion: item.motion });
  }
}

/** Clicked in the library, so it goes to what is selected. */
export function placeOnSelection(item: LibraryItem): Promise<void> {
  const { model, selectedId, selectedEdgeId } = useEditor.getState();
  const node = model?.nodes.find((n) => n.id === selectedId);
  if (node && item.type === 'line') {
    return insert(STEP, { from: node.id, groupId: node.groupId, line: item.line }).then(
      () => undefined,
    );
  }
  const icon = iconChange(item, node?.id);
  if (icon) return change(icon).then(() => undefined);
  if (item.type === 'node') return insert(item, afterSelection()).then(() => undefined);
  return place(item, {
    nodeId: node?.id,
    // A motion for lines means nothing to a node.
    edgeId: selectedEdgeId,
    groupId: node?.groupId,
  });
}

/** Where a node added after the selected one goes: next to it, in the same group. */
export function afterSelection(): Place {
  const { model, selectedId } = useEditor.getState();
  const node = model?.nodes.find((n) => n.id === selectedId);
  return node ? { from: node.id, groupId: node.groupId } : {};
}

export async function removeSelection(): Promise<void> {
  const { selectedIds, selectedEdgeId, select } = useEditor.getState();
  const [first, ...rest] = selectedIds.map((id): Edit => ({ type: 'remove-node', id }));
  if (!first && selectedEdgeId === undefined) return;
  select(undefined);
  await change(first ? [first, ...rest] : { type: 'remove-edge', id: selectedEdgeId! });
}

/** The library item being dragged. Kept here because a page cannot read drag data until the drop. */
let dragged: LibraryItem | undefined;
export const DRAG_TYPE = 'application/x-flowforge-item';
export const setDragged = (item: LibraryItem | undefined) => (dragged = item);
export const getDragged = () => dragged;

/** Gives the node that is waiting for one an icon. */
export async function setIcon(icon: string): Promise<void> {
  const { iconFor, setIconFor } = useEditor.getState();
  setIconFor(undefined);
  if (iconFor !== undefined) await change({ type: 'set-node', id: iconFor, icon });
}
