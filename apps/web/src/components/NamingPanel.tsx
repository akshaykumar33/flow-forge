'use client';

import type { GraphModel } from '@flowforge/core';
import {
  namingTransform,
  runTransform,
  type LabelCase,
  type NamingProfile,
} from '@flowforge/transforms';
import { useMemo, useRef, useState } from 'react';
import { useEditor } from '../store';
import { Select } from '../ui/Select';

const CASES: Record<LabelCase, string> = {
  preserve: 'As written',
  kebab: 'kebab-case',
  snake: 'snake_case',
  title: 'Title Case',
  upper: 'UPPER CASE',
};

/** A dropdown cannot hold an empty value; group options start with `group:`. */
const EVERY_NODE = 'every';

const DEFAULT_PROFILE: NamingProfile = { template: '{env}-{label}', case: 'kebab', env: 'prod' };

type TextKey = 'env' | 'region' | 'prefix' | 'suffix';
const TEXT_FIELDS: [TextKey, string][] = [
  ['env', 'Environment'],
  ['region', 'Region'],
  ['prefix', 'Prefix'],
  ['suffix', 'Suffix'],
];
const TOKENS = ['label', 'env', 'region', 'prefix', 'suffix', 'seq', 'category'];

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

const labelClass = 'flex min-w-0 flex-col gap-1.5 text-xs text-muted';
const fieldClass = 'field text-[13px] text-ink';

/**
 * Edits a draft naming rule and shows every rename before anything changes. Only "Apply" touches
 * the diagram, and the Mermaid source keeps the original labels either way.
 */
export function NamingPanel() {
  const baseModel = useEditor((s) => s.baseModel);
  const applied = useEditor((s) => s.decisions.naming);
  const setNaming = useEditor((s) => s.setNaming);
  const [draft, setDraft] = useState<NamingProfile>(applied ?? DEFAULT_PROFILE);
  const template = useRef<HTMLInputElement>(null);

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

  const insertToken = (token: string) => {
    const input = template.current;
    const at = input?.selectionStart ?? draft.template.length;
    const end = input?.selectionEnd ?? at;
    const text = `{${token}}`;
    setDraft({
      ...draft,
      template: draft.template.slice(0, at) + text + draft.template.slice(end),
    });
    // After React has written the new value, put the cursor behind the token.
    requestAnimationFrame(() => {
      input?.focus();
      input?.setSelectionRange(at + text.length, at + text.length);
    });
  };

  return (
    <div className="flex h-full flex-col gap-6 overflow-auto px-5 pb-6">
      <form
        aria-label="Naming rule"
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (renames.length > 0) setNaming(draft);
        }}
      >
        <div className="flex flex-col gap-2">
          <label className={labelClass}>
            Pattern
            <input
              ref={template}
              className={`${fieldClass} font-mono`}
              value={draft.template}
              spellCheck={false}
              onChange={(e) => setDraft({ ...draft, template: e.target.value })}
            />
          </label>
          <div role="group" aria-label="Insert into the pattern" className="flex flex-wrap gap-1">
            {TOKENS.map((token) => (
              <button
                key={token}
                type="button"
                aria-label={`Insert ${token}`}
                onClick={() => insertToken(token)}
                className="h-6 rounded-md bg-hover px-2 text-xs text-muted hover:text-ink"
              >
                {token}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {/* Only the values this pattern uses. */}
          {TEXT_FIELDS.filter(([key]) => draft.template.includes(`{${key}}`)).map(
            ([key, label]) => (
              <label key={key} className={labelClass}>
                {label}
                <input
                  className={fieldClass}
                  value={draft[key] ?? ''}
                  spellCheck={false}
                  onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
                />
              </label>
            ),
          )}
          <div className={labelClass}>
            Style
            <Select
              label="Style"
              value={draft.case ?? 'preserve'}
              options={Object.entries(CASES).map(([value, name]) => ({ value, name }))}
              onChange={(value) => setDraft({ ...draft, case: value as LabelCase })}
            />
          </div>
          <div className={labelClass}>
            Apply to
            <Select
              label="Apply to"
              value={draft.groupIds?.[0] === undefined ? EVERY_NODE : `group:${draft.groupIds[0]}`}
              options={[
                { value: EVERY_NODE, name: 'Every node' },
                ...(baseModel?.groups ?? []).map((g) => ({
                  value: `group:${g.id}`,
                  name: `Inside ${g.label}`,
                })),
              ]}
              onChange={(value) => {
                const { groupIds: _all, ...rest } = draft;
                setDraft(
                  value === EVERY_NODE
                    ? rest
                    : { ...rest, groupIds: [value.slice('group:'.length)] },
                );
              }}
            />
          </div>
        </div>

        <div className="flex gap-2">
          <button
            type="submit"
            disabled={renames.length === 0 || isApplied}
            className="button button-primary flex-1"
          >
            {isApplied
              ? 'Applied'
              : `Rename ${renames.length} ${renames.length === 1 ? 'label' : 'labels'}`}
          </button>
          {applied && (
            <button type="button" onClick={() => setNaming(undefined)} className="button">
              Remove
            </button>
          )}
        </div>
      </form>

      <section aria-label="Rename preview" className="min-w-0">
        <p className="text-xs text-muted" aria-live="polite">
          {renames.length === 0
            ? 'This rule renames nothing.'
            : 'Preview. Your source keeps the original names.'}
        </p>
        {messages.map((m) => (
          <p key={m} className="pt-2 text-xs text-warn">
            {m}
          </p>
        ))}
        <ul className="pt-1">
          {renames.map((r) => (
            <li key={r.id} className="border-b border-line py-2.5 last:border-0">
              <del className="block truncate text-xs text-muted no-underline" title={r.before}>
                {r.before}
              </del>
              <ins className="block truncate font-medium no-underline" title={r.after}>
                {r.after}
              </ins>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
