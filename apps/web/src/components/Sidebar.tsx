'use client';

import { PanelLeft } from 'lucide-react';
import { Tabs } from 'radix-ui';
import { useEditor, type SideTab } from '../store';
import { IconButton } from '../ui/IconButton';
import { NamingPanel } from './NamingPanel';
import { Outline } from './Outline';
import { GOTO_LINE_EVENT, SourceEditor } from './SourceEditor';

const TABS: [SideTab, string][] = [
  ['source', 'Source'],
  ['outline', 'Outline'],
  ['naming', 'Naming'],
];

/** What needs attention, in the reader's words, right under the text that caused it. */
function Problems() {
  const diagnostics = useEditor((s) => s.diagnostics);
  const problems = diagnostics.filter((d) => d.severity !== 'info');
  return (
    <section
      aria-label="Problems"
      aria-live="polite"
      className={
        problems.length > 0 ? 'max-h-40 shrink-0 overflow-auto border-t border-line p-2' : ''
      }
    >
      {problems.map((d, i) => (
        <button
          key={i}
          type="button"
          disabled={!d.range}
          onClick={() =>
            window.dispatchEvent(new CustomEvent(GOTO_LINE_EVENT, { detail: d.range!.startLine }))
          }
          className="flex w-full gap-3 rounded-lg px-3 py-2 text-left text-xs enabled:hover:bg-hover"
        >
          <span
            className={`shrink-0 font-medium ${d.severity === 'error' ? 'text-error' : 'text-warn'}`}
          >
            {d.severity === 'error' ? 'Error' : 'Warning'}
            {d.range && `, line ${d.range.startLine}`}
          </span>
          <span className="min-w-0 text-muted">{d.message.split('\n')[0]}</span>
        </button>
      ))}
    </section>
  );
}

export function Sidebar() {
  const { sideTab, showTab, setSidebarOpen } = useEditor();
  return (
    <Tabs.Root
      value={sideTab}
      onValueChange={(tab) => showTab(tab as SideTab)}
      className="flex h-full min-w-[280px] flex-col bg-side"
    >
      <div className="flex h-14 shrink-0 items-center justify-between pl-5 pr-3">
        <span className="font-serif text-lg font-medium tracking-[-0.01em]">FlowForge</span>
        <IconButton label="Hide sidebar" onClick={() => setSidebarOpen(false)}>
          <PanelLeft aria-hidden />
        </IconButton>
      </div>
      <Tabs.List
        aria-label="Sidebar"
        className="mx-5 mb-4 grid shrink-0 grid-cols-3 rounded-[10px] bg-hover p-0.5"
      >
        {TABS.map(([id, label]) => (
          <Tabs.Trigger
            key={id}
            value={id}
            className="h-7 rounded-lg text-muted data-[state=active]:bg-raised data-[state=active]:font-medium data-[state=active]:text-ink data-[state=active]:shadow-sm"
          >
            {label}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      {/* Every panel stays mounted, so text undo and a half-written rule survive a tab switch. */}
      <Tabs.Content
        value="source"
        forceMount
        className="flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden"
      >
        <div className="min-h-0 flex-1 pl-2">
          <SourceEditor />
        </div>
        <Problems />
      </Tabs.Content>
      <Tabs.Content
        value="outline"
        forceMount
        className="min-h-0 flex-1 data-[state=inactive]:hidden"
      >
        <Outline />
      </Tabs.Content>
      <Tabs.Content
        value="naming"
        forceMount
        className="min-h-0 flex-1 data-[state=inactive]:hidden"
      >
        <NamingPanel />
      </Tabs.Content>
    </Tabs.Root>
  );
}
