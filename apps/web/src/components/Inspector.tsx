'use client';

import type { GraphModel, Inference, NodeMotion } from '@flowforge/core';
import { isSymbol, takesIcon } from '@flowforge/core';
import { serviceById } from '@flowforge/providers';
import { Copy, Play, Trash, X } from '@phosphor-icons/react';
import type { ReactNode } from 'react';
import { duplicate } from '../arrange';
import { change, removeSelection } from '../editing';
import { NODE_MOTION_NAMES, SHAPE_LIST, sourceLabel } from '../shapes';
import { useEditor } from '../store';
import { NodeGlyph } from '../ui/Glyph';
import { IconButton } from '../ui/IconButton';
import { Select } from '../ui/Select';

const KEY_NAMES: Record<string, string> = {
  service: 'Service',
  provider: 'Provider',
  category: 'Category',
  'original-label': 'Original name',
};
const MOTIONS = [
  { value: 'none', name: 'Still' },
  ...Object.entries(NODE_MOTION_NAMES).map(([value, name]) => ({ value, name })),
];
const PROVIDERS: Record<string, string> = { aws: 'AWS', azure: 'Azure', gcp: 'Google Cloud' };

const readable = (i: Inference) =>
  serviceById(i.value)?.name ?? (i.key === 'provider' ? PROVIDERS[i.value] : undefined) ?? i.value;

/** How sure FlowForge is, in words. A guess is never shown as a fact. */
function basis(i: Inference): string {
  if (i.provenance === 'user') return 'Your choice';
  if (i.provenance === 'source') return 'From your source';
  if (i.provenance === 'deterministic') return 'Exact match';
  return `${Math.round(i.confidence * 100)}% sure`;
}

function Row({ name, note, children }: { name: string; note?: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline gap-4 border-t border-line py-2.5">
      <dt className="w-20 shrink-0 text-muted">{name}</dt>
      <dd className="min-w-0 flex-1 break-words">
        {children}
        {note && <span className="block text-xs text-muted">{note}</span>}
      </dd>
    </div>
  );
}

/** Everything the canvas can do to a node, for people who do not use a pointer. */
function EditNode({ node }: { node: GraphModel['nodes'][number] }) {
  const model = useEditor((s) => s.model)!;
  const name = sourceLabel(node);
  const { iconFor, setIconFor } = useEditor();
  const save = (label: string) => {
    if (label.trim() !== '' && label !== name) {
      void change({ type: 'set-node', id: node.id, label: label.trim() });
    }
  };
  return (
    <section aria-label="Edit" className="mt-5 grid grid-cols-2 gap-3">
      {!isSymbol(node.shape) && (
        <label className="col-span-2 grid gap-1.5 text-xs text-muted">
          Name
          <input
            key={`${node.id} ${name}`}
            className="field text-[13px] text-ink"
            defaultValue={name}
            onBlur={(e) => save(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && save(e.currentTarget.value)}
          />
        </label>
      )}
      <div className="flex min-w-0 flex-col gap-1.5 text-xs text-muted">
        Shape
        <Select
          label="Shape"
          value={node.shape === 'unknown' ? '' : node.shape}
          placeholder="Unknown"
          options={SHAPE_LIST.map(([value, name]) => ({ value, name }))}
          onChange={(shape) =>
            void change({ type: 'set-node', id: node.id, shape: shape as typeof node.shape })
          }
        />
      </div>
      <div className="flex min-w-0 flex-col gap-1.5 text-xs text-muted">
        Group
        <Select
          label="Group"
          value={node.groupId === undefined ? 'none' : `group:${node.groupId}`}
          options={[
            { value: 'none', name: 'None' },
            ...model.groups.map((g) => ({ value: `group:${g.id}`, name: g.label || g.id })),
          ]}
          onChange={(value) =>
            void change({
              type: 'move-node',
              id: node.id,
              ...(value !== 'none' && { groupId: value.slice('group:'.length) }),
            })
          }
        />
      </div>
      {takesIcon(node.shape) && (
        <div className="flex min-w-0 flex-col gap-1.5 text-xs text-muted">
          Icon
          <div className="flex gap-1.5">
            <button
              type="button"
              aria-label="Choose an icon"
              aria-pressed={iconFor === node.id}
              className="field min-w-0 flex-1 truncate text-left text-[13px] text-ink aria-pressed:border-accent"
              onClick={() => setIconFor(iconFor === node.id ? undefined : node.id)}
            >
              {node.icon ? 'Change' : 'Automatic'}
            </button>
            {node.icon && (
              <IconButton
                label="Automatic icon"
                onClick={() => void change({ type: 'set-node', id: node.id, icon: 'auto' })}
              >
                <X aria-hidden />
              </IconButton>
            )}
          </div>
        </div>
      )}
      <div className="flex min-w-0 flex-col gap-1.5 text-xs text-muted">
        Motion
        <Select
          label="Motion"
          value={node.motion ?? 'none'}
          options={MOTIONS}
          onChange={(motion) =>
            void change({ type: 'set-node', id: node.id, motion: motion as NodeMotion | 'none' })
          }
        />
      </div>
      <div className="col-span-2 flex min-w-0 flex-col gap-1.5 text-xs text-muted">
        Connect to
        <Select
          label="Connect to"
          value=""
          placeholder="Choose a node"
          options={model.nodes
            .filter((n) => n.id !== node.id)
            .map((n) => ({ value: n.id, name: n.label || n.id }))}
          onChange={(target) => void change({ type: 'connect', source: node.id, target })}
        />
      </div>
    </section>
  );
}

/** Appears only while a node is selected, so the diagram has the space the rest of the time. */
export function Inspector() {
  const { model, selectedId, select, suggestions, accept, ignore, playFlow } = useEditor();
  const node = model?.nodes.find((n) => n.id === selectedId);
  if (!model || !node) return null;

  const open = suggestions.filter((s) => s.elementId === node.id);
  const group = model.groups.find((g) => g.id === node.groupId);
  const incoming = model.edges.filter((e) => e.target === node.id).length;
  const outgoing = model.edges.filter((e) => e.source === node.id).length;

  return (
    <aside
      aria-label="Inspector"
      className="floating card-in absolute inset-x-3 bottom-20 z-10 max-h-[45%] overflow-auto rounded-2xl p-5 md:inset-x-auto md:bottom-auto md:right-4 md:top-1 md:max-h-[calc(100%-7rem)] md:w-[300px]"
    >
      <div className="flex items-start justify-between gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-hover [&>*]:size-6 [&_svg]:size-6">
          <NodeGlyph node={node} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs text-muted">{group?.label ?? 'Node'}</p>
          <h2 className="text-balance break-words font-serif text-[22px] font-medium leading-tight tracking-[-0.02em]">
            {node.label || node.id}
          </h2>
        </div>
        <IconButton label="Close" className="-mr-2 -mt-2" onClick={() => select(undefined)}>
          <X aria-hidden />
        </IconButton>
      </div>

      <button type="button" className="button mt-4 w-full" onClick={() => playFlow(node.id)}>
        <Play aria-hidden weight="fill" className="size-3.5 text-accent" /> Play from here
      </button>

      <EditNode node={node} />

      {open.length > 0 && (
        <section aria-label="Suggestions" className="mt-5 flex flex-col gap-4">
          {open.map((s) => {
            const name = serviceById(s.inference.value)?.name ?? s.inference.value;
            return (
              <div key={s.inference.value} className="rounded-xl bg-accent-soft p-4">
                <p className="text-[15px] font-medium">Is this {name}?</p>
                <p className="mt-1 text-xs text-muted">
                  {basis(s.inference)}. {s.inference.reason}
                </p>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={() => accept(s)}
                    aria-label={`Apply ${name}`}
                    className="button button-primary flex-1"
                  >
                    Yes
                  </button>
                  <button
                    type="button"
                    onClick={() => ignore(s)}
                    aria-label={`Ignore ${name}`}
                    className="button flex-1"
                  >
                    No
                  </button>
                </div>
              </div>
            );
          })}
        </section>
      )}

      <dl className="mt-5">
        {node.inferences.map((i) => (
          <Row
            key={i.key}
            name={KEY_NAMES[i.key] ?? i.key}
            // Provider and category follow from the service, so saying it once is enough.
            note={i.key === 'service' || node.inferences.length === 1 ? basis(i) : undefined}
          >
            <span className="inline-block first-letter:uppercase">{readable(i)}</span>
          </Row>
        ))}
        <Row name="Links">
          {incoming} in, {outgoing} out
        </Row>
        <Row name="ID">
          <span className="font-mono text-xs">{node.id}</span>
        </Row>
      </dl>

      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="button" onClick={() => void duplicate([node.id])}>
          <Copy aria-hidden weight="duotone" className="size-4" /> Duplicate
        </button>
        <button type="button" className="button" onClick={() => void removeSelection()}>
          <Trash aria-hidden weight="duotone" className="size-4" /> Delete
        </button>
      </div>
    </aside>
  );
}
