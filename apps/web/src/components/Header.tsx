'use client';

import { ChevronDown, PanelLeft, Redo2, Search, Undo2 } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { EXPORTS, exportDiagram } from '../actions';
import { useEditor } from '../store';
import { IconButton } from '../ui/IconButton';
import type { SaveStatus } from '../useWorkspace';
import { ThemePicker } from './ThemePicker';

const SAVE_TEXT: Record<SaveStatus, string> = {
  saved: 'Saved in this browser',
  unsaved: 'Saving…',
  unavailable: 'Not saved: this browser blocks storage',
};

export function Header({ saveStatus }: { saveStatus: SaveStatus }) {
  const { title, setTitle, model, svg, past, future, undo, redo } = useEditor();
  const { sidebarOpen, setSidebarOpen, setCommandOpen } = useEditor();

  return (
    <header className="flex h-14 shrink-0 items-center gap-1 px-3">
      {!sidebarOpen && (
        <IconButton label="Show sidebar" onClick={() => setSidebarOpen(true)}>
          <PanelLeft aria-hidden />
        </IconButton>
      )}
      <div className="flex min-w-0 flex-1 items-baseline gap-2">
        <h1 className="min-w-0">
          <input
            aria-label="Diagram title"
            value={title}
            maxLength={200}
            placeholder="Untitled"
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            className="field-sizing-content h-9 min-w-20 max-w-full truncate rounded-lg px-2 font-serif text-lg font-medium tracking-[-0.01em] placeholder:text-muted hover:bg-hover focus:bg-hover"
          />
        </h1>
        <span
          aria-live="polite"
          className={`hidden shrink-0 text-xs lg:inline ${saveStatus === 'unavailable' ? 'text-warn' : 'text-muted'}`}
        >
          {SAVE_TEXT[saveStatus]}
        </span>
      </div>

      <div role="group" aria-label="History" className="hidden sm:flex">
        <IconButton label="Undo" shortcut="Ctrl Z" inactive={past.length === 0} onClick={undo}>
          <Undo2 aria-hidden />
        </IconButton>
        <IconButton label="Redo" shortcut="Ctrl ⇧ Z" inactive={future.length === 0} onClick={redo}>
          <Redo2 aria-hidden />
        </IconButton>
      </div>
      <IconButton
        label="Search and commands"
        shortcut="Ctrl K"
        onClick={() => setCommandOpen(true)}
      >
        <Search aria-hidden />
      </IconButton>
      <ThemePicker />

      <DropdownMenu.Root>
        <DropdownMenu.Trigger
          className="button button-primary ml-2 pr-2.5"
          disabled={!model || !svg}
        >
          Export
          <ChevronDown aria-hidden className="size-3.5" />
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content align="end" sideOffset={8} className="floating popover w-64">
            {EXPORTS.map(({ format, name, hint }) => (
              <DropdownMenu.Item
                key={format}
                onSelect={() => void exportDiagram(format)}
                className="menu-item justify-between"
              >
                <span>{name}</span>
                <span className="text-xs text-muted">{hint}</span>
              </DropdownMenu.Item>
            ))}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </header>
  );
}
