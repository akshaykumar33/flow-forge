'use client';

import type { GraphModel } from '@flowforge/core';
import { Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useEditor } from '../store';

interface Row {
  id: string;
  label: string;
  depth: number;
  kind: 'group' | 'node';
}

/** Groups, then their members, nested by depth; ungrouped nodes last. */
function rows(model: GraphModel): Row[] {
  const out: Row[] = [];
  const walk = (parent: string | undefined, depth: number) => {
    for (const g of model.groups.filter((g) => g.parentId === parent)) {
      out.push({ id: g.id, label: g.label, depth, kind: 'group' });
      walk(g.id, depth + 1);
    }
    for (const n of model.nodes.filter((n) => n.groupId === parent)) {
      out.push({ id: n.id, label: n.label, depth, kind: 'node' });
    }
  };
  walk(undefined, 0);
  return out;
}

/** Keyboard-accessible way to find and select nodes, mirroring clicks on the canvas. */
export function Outline() {
  const { model, selectedId, revealNode } = useEditor();
  const [query, setQuery] = useState('');
  const search = useRef<HTMLInputElement>(null);

  // "/" jumps to search, as in most developer tools, unless the user is typing somewhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      if ((e.target as HTMLElement | null)?.closest('.cm-editor, input, select, textarea')) return;
      e.preventDefault();
      search.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const all = useMemo(() => (model ? rows(model) : []), [model]);
  const needle = query.trim().toLowerCase();
  const visible = needle
    ? all.filter(
        (r) =>
          r.kind === 'node' &&
          (r.label.toLowerCase().includes(needle) || r.id.toLowerCase().includes(needle)),
      )
    : all;

  return (
    <nav
      aria-label="Diagram outline"
      className="flex w-56 shrink-0 flex-col border-r border-line bg-panel"
    >
      <div className="relative border-b border-line p-2">
        <Search
          aria-hidden
          className="pointer-events-none absolute left-4 top-1/2 size-3.5 -translate-y-1/2 text-muted"
        />
        <input
          ref={search}
          type="search"
          aria-label="Find a node"
          aria-keyshortcuts="/"
          placeholder="Find a node  /"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && needle && visible[0]) revealNode(visible[0].id);
            if (e.key === 'Escape') setQuery('');
          }}
          className="h-8 w-full rounded-md border border-line bg-ground pl-7 pr-2 text-sm placeholder:text-muted hover:border-muted"
        />
      </div>
      <p className="sr-only" aria-live="polite">
        {needle && `${visible.length} ${visible.length === 1 ? 'match' : 'matches'}`}
      </p>
      <div className="min-h-0 flex-1 overflow-auto p-2">
        {!model ? (
          <p className="px-1.5 text-sm text-muted">Nothing to show until the source parses.</p>
        ) : visible.length === 0 ? (
          <p className="px-1.5 text-sm text-muted">
            {needle ? `No node matches “${query.trim()}”.` : 'This diagram has no nodes yet.'}
          </p>
        ) : (
          <ul className="flex flex-col gap-0.5">
            {visible.map((row) => (
              <li key={`${row.kind}:${row.id}`}>
                {row.kind === 'group' ? (
                  <span
                    className="block truncate py-1 text-xs font-semibold text-muted"
                    style={{ paddingLeft: 6 + row.depth * 14 }}
                  >
                    {row.label}
                  </span>
                ) : (
                  <button
                    type="button"
                    aria-pressed={row.id === selectedId}
                    onClick={() => revealNode(row.id)}
                    className={`block w-full truncate rounded px-1.5 py-1 text-left text-sm ${
                      row.id === selectedId ? 'bg-accent/15 text-accent' : 'hover:bg-line/50'
                    }`}
                    style={{ paddingLeft: 6 + (needle ? 0 : row.depth * 14) }}
                  >
                    {row.label}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </nav>
  );
}
