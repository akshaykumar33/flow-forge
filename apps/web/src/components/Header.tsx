'use client';

import {
  ArrowUUpLeft,
  ArrowUUpRight,
  CaretDown,
  Export,
  MagnifyingGlass,
  SidebarSimple,
} from '@phosphor-icons/react';
import { DropdownMenu } from 'radix-ui';
import { exportDiagram, exportsFor } from '../actions';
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
  const { title, setTitle, chart, model, svg, past, future, undo, redo } = useEditor();
  const { sidebarOpen, setSidebarOpen, setCommandOpen } = useEditor();

  return (
    <header className="flex h-16 shrink-0 items-center gap-1 px-3">
      {!sidebarOpen && (
        <IconButton label="Show sidebar" onClick={() => setSidebarOpen(true)}>
          <SidebarSimple aria-hidden weight="duotone" />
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
            className="field-sizing-content h-9 min-w-20 max-w-full truncate rounded-lg px-2 font-serif text-[15px] md:text-[22px] font-medium tracking-[-0.02em] placeholder:text-muted hover:bg-hover focus:bg-hover"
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
          <ArrowUUpLeft aria-hidden />
        </IconButton>
        <IconButton label="Redo" shortcut="Ctrl ⇧ Z" inactive={future.length === 0} onClick={redo}>
          <ArrowUUpRight aria-hidden />
        </IconButton>
      </div>
      <IconButton
        label="Search and commands"
        shortcut="Ctrl K"
        onClick={() => setCommandOpen(true)}
      >
        <MagnifyingGlass aria-hidden weight="duotone" />
      </IconButton>
      <ThemePicker />

      <DropdownMenu.Root>
        <DropdownMenu.Trigger
          className="button button-primary ml-2 pl-3 pr-2.5"
          disabled={!model || !svg}
        >
          <Export aria-hidden weight="bold" className="size-4" />
          Export
          <CaretDown aria-hidden weight="bold" className="size-3" />
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content align="end" sideOffset={8} className="floating popover w-72">
            {exportsFor(chart).map(({ format, name, hint, Icon }) => (
              <DropdownMenu.Item
                key={format}
                onSelect={() => void exportDiagram(format)}
                className="menu-item"
              >
                <Icon aria-hidden weight="duotone" className="size-[18px] shrink-0 text-accent" />
                <span className="flex-1">{name}</span>
                <span className="text-xs text-muted">{hint}</span>
              </DropdownMenu.Item>
            ))}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </header>
  );
}
