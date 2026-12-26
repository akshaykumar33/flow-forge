import { isSymbol, type NodeShape } from '@flowforge/core';
import { editSource, isSafeId, parse, type Edit } from '@flowforge/parser';
import { toast } from 'sonner';
import { useEditor } from './store';

/** Text that only exists in the source, which writing the diagram again would lose. */
const ONLY_IN_TEXT = /%%|:::|^\s*(?:style|classDef|class|linkStyle|click)\s/m;

/** One at a time, so quick clicks build on each other instead of on the same text. */
let queue: Promise<unknown> = Promise.resolve();

/**
 * Changes the diagram by changing its Mermaid source, the only place it is stored. Resolves with
 * whether it worked. Every change is one undo step.
 */
export function change(make: Edit | ((source: string) => Edit)): Promise<boolean> {
  const run = async () => {
    for (;;) {
      const { source } = useEditor.getState();
      const result = await editSource(
        source,
        typeof make === 'function' ? make(source) : make,
        parse,
      );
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
      useEditor.getState().applyEdit(result.source);
      if (result.rewritten && ONLY_IN_TEXT.test(source)) {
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

export interface Item {
  label: string;
  shape: NodeShape;
}
interface Place {
  /** Draw an arrow from this node. */
  from?: string | undefined;
  groupId?: string | undefined;
}

export const STEP: Item = { label: 'Step', shape: 'rectangle' };

/** Adds a node and selects it. `name` opens its label for typing. */
export async function insert(item: Item, { from, groupId }: Place = {}, name = false) {
  let id = '';
  const done = await change((source) => {
    id = newId(item.label, source);
    return {
      type: 'add-node',
      id,
      ...item,
      ...(from !== undefined && { from }),
      ...(groupId !== undefined && { groupId }),
    };
  });
  if (!done) return;
  const { select, startRename } = useEditor.getState();
  select(id);
  if (name && !isSymbol(item.shape)) startRename(id);
}

/** Where a node added after the selected one goes: next to it, in the same group. */
export function afterSelection(): Place {
  const { model, selectedId } = useEditor.getState();
  const node = model?.nodes.find((n) => n.id === selectedId);
  return node ? { from: node.id, groupId: node.groupId } : {};
}

export async function removeSelection(): Promise<void> {
  const { selectedId, selectedEdgeId, select } = useEditor.getState();
  if (selectedId === undefined && selectedEdgeId === undefined) return;
  select(undefined);
  await change(
    selectedId === undefined
      ? { type: 'remove-edge', id: selectedEdgeId! }
      : { type: 'remove-node', id: selectedId },
  );
}

/** The library item being dragged. Kept here because a page cannot read drag data until the drop. */
let dragged: Item | undefined;
export const DRAG_TYPE = 'application/x-flowforge-item';
export const setDragged = (item: Item | undefined) => (dragged = item);
export const getDragged = () => dragged;
