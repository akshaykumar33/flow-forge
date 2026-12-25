'use client';

import type { GraphModel } from '@flowforge/core';
import { useMemo } from 'react';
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

/** Keyboard-accessible way to select nodes, mirroring clicks on the canvas. */
export function Outline() {
  const { model, selectedId, revealNode } = useEditor();
  const all = useMemo(() => (model ? rows(model) : []), [model]);

  return (
    <nav aria-label="Diagram outline" className="h-full overflow-auto px-3 pb-6">
      {all.length === 0 ? (
        <p className="px-2 text-muted">Nodes appear here once the source is valid.</p>
      ) : (
        <ul className="flex flex-col">
          {all.map((row) => (
            <li key={`${row.kind}:${row.id}`}>
              {row.kind === 'group' ? (
                <span
                  className="block truncate pb-1 pt-3 text-xs text-muted"
                  style={{ paddingLeft: 8 + row.depth * 14 }}
                >
                  {row.label}
                </span>
              ) : (
                <button
                  type="button"
                  aria-pressed={row.id === selectedId}
                  onClick={() => revealNode(row.id)}
                  className="block w-full truncate rounded-lg px-2 py-1.5 text-left hover:bg-hover aria-pressed:bg-accent-soft aria-pressed:font-medium aria-pressed:text-accent"
                  style={{ paddingLeft: 8 + row.depth * 14 }}
                >
                  {row.label || row.id}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </nav>
  );
}
