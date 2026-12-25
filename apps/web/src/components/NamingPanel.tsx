'use client';

import type { GraphModel } from '@flowforge/core';
import {
  namingTransform,
  runTransform,
  type LabelCase,
  type NamingProfile,
} from '@flowforge/transforms';
import { useMemo, useState } from 'react';
import { useEditor } from '../store';

const CASES: Record<LabelCase, string> = {
  preserve: 'As written',
  kebab: 'kebab-case',
  snake: 'snake_case',
  title: 'Title Case',
  upper: 'UPPER CASE',
};

const DEFAULT_PROFILE: NamingProfile = { template: '{env}-{label}', case: 'kebab', env: 'prod' };

const field =
  'h-8 w-full rounded-md border border-line bg-ground px-2 text-sm text-ink hover:border-muted';

type TextKey = 'env' | 'region' | 'prefix' | 'suffix';
const TEXT_FIELDS: [TextKey, string][] = [
  ['env', 'Environment'],
  ['region', 'Region'],
  ['prefix', 'Prefix'],
  ['suffix', 'Suffix'],
];

/** Label changes the draft would make, compared with the labels written in the source. */
function preview(model: GraphModel, draft: NamingProfile) {
  const result = runTransform(namingTransform, model, draft);
  if (!result.ok) return { renames: [], messages: result.diagnostics.map((d) => d.message) };
  const renames = result.changes.flatMap((c) =>
    c.type === 'modified' && c.kind === 'node' && c.field === 'label'
      ? [{ id: c.id, before: String(c.before), after: String(c.after) }]
      : [],
  );
  return { renames, messages: result.diagnostics.map((d) => d.message) };
}

/**
 * Edits a draft naming rule and shows every rename before anything changes. Only "Apply" touches
 * the diagram, and the Mermaid source keeps the original labels either way.
 */
export function NamingPanel() {
  const baseModel = useEditor((s) => s.baseModel);
  const applied = useEditor((s) => s.decisions.naming);
  const setNaming = useEditor((s) => s.setNaming);
  const [draft, setDraft] = useState<NamingProfile>(applied ?? DEFAULT_PROFILE);

  // Undo, redo and opening a file change the applied rule from outside; follow them.
  const [lastApplied, setLastApplied] = useState(applied);
  if (applied !== lastApplied) {
    setLastApplied(applied);
    if (applied) setDraft(applied);
  }

  const { renames, messages } = useMemo(
    () => (baseModel ? preview(baseModel, draft) : { renames: [], messages: [] }),
    [baseModel, draft],
  );
  const isApplied = applied !== undefined && JSON.stringify(applied) === JSON.stringify(draft);

  return (
    <div className="flex h-full">
      <form
        aria-label="Naming rule"
        className="flex w-[600px] shrink-0 flex-col gap-2 overflow-auto border-r border-line p-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (renames.length > 0) setNaming(draft);
        }}
      >
        <div className="flex gap-2">
          <label className="flex flex-[1.6] flex-col gap-1 text-xs text-muted">
            Template
            <input
              className={`${field} font-mono`}
              value={draft.template}
              spellCheck={false}
              aria-describedby="naming-tokens"
              onChange={(e) => setDraft({ ...draft, template: e.target.value })}
            />
          </label>
          <label className="flex flex-1 flex-col gap-1 text-xs text-muted">
            Case
            <select
              className={field}
              value={draft.case ?? 'preserve'}
              onChange={(e) => setDraft({ ...draft, case: e.target.value as LabelCase })}
            >
              {Object.entries(CASES).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-1 flex-col gap-1 text-xs text-muted">
            Apply to
            <select
              className={field}
              value={draft.groupIds?.[0] ?? ''}
              onChange={(e) => {
                const { groupIds: _all, ...rest } = draft;
                setDraft(e.target.value ? { ...rest, groupIds: [e.target.value] } : rest);
              }}
            >
              <option value="">Every node</option>
              {baseModel?.groups.map((g) => (
                <option key={g.id} value={g.id}>
                  Inside {g.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p id="naming-tokens" className="font-mono text-[11px] text-muted">
          {'{label} {env} {region} {prefix} {suffix} {seq} {category}'}
        </p>
        <div className="flex items-end gap-2">
          {TEXT_FIELDS.map(([key, label]) => (
            <label key={key} className="flex min-w-0 flex-1 flex-col gap-1 text-xs text-muted">
              {label}
              <input
                className={field}
                value={draft[key] ?? ''}
                spellCheck={false}
                onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
              />
            </label>
          ))}
          <button
            type="submit"
            disabled={renames.length === 0 || isApplied}
            className="h-8 rounded-md bg-accent px-3 text-sm font-semibold text-accent-ink disabled:opacity-50"
          >
            {isApplied ? 'Applied' : 'Apply'}
          </button>
          {applied && (
            <button
              type="button"
              onClick={() => setNaming(undefined)}
              className="h-8 rounded-md border border-line px-3 text-sm hover:border-muted"
            >
              Remove
            </button>
          )}
        </div>
      </form>

      <section aria-label="Rename preview" className="min-w-0 flex-1 overflow-auto p-3 text-sm">
        <h3 className="pb-2 text-xs text-muted" aria-live="polite">
          {renames.length === 0
            ? 'This rule renames nothing.'
            : `${renames.length} ${renames.length === 1 ? 'label changes' : 'labels change'}. Your source keeps the originals.`}
        </h3>
        {messages.map((m) => (
          <p key={m} className="pb-1 text-xs text-warn">
            {m}
          </p>
        ))}
        {renames.length > 0 && (
          <table className="w-full table-fixed border-collapse text-left font-mono text-xs">
            <thead className="sr-only">
              <tr>
                <th scope="col">Before</th>
                <th scope="col">After</th>
              </tr>
            </thead>
            <tbody>
              {renames.map((r) => (
                <tr key={r.id} className="border-t border-line">
                  <td className="truncate py-1.5 pr-3 text-muted" title={r.before}>
                    {r.before}
                  </td>
                  <td className="truncate py-1.5 text-ok" title={r.after}>
                    {r.after}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
