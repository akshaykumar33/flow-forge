'use client';

import { themes } from '@flowforge/renderer';
import { Command } from 'cmdk';
import { FileDown, FilePlus2, FolderOpen, Palette, Play, Shapes, Square } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { useEffect, type ReactNode } from 'react';
import { EXPORTS, exportDiagram, pickFile } from '../actions';
import { EXAMPLES } from '../examples';
import { useEditor } from '../store';
import { THEME_ORDER } from '../ui/appearance';

const groupClass =
  '[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:text-muted';

function Item(props: { value: string; onRun(): void; icon: ReactNode; children: ReactNode }) {
  const setCommandOpen = useEditor((s) => s.setCommandOpen);
  return (
    <Command.Item
      value={props.value}
      onSelect={() => {
        setCommandOpen(false);
        props.onRun();
      }}
      className="menu-item [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted"
    >
      {props.icon}
      <span className="truncate">{props.children}</span>
    </Command.Item>
  );
}

/** Find any node or run any action by typing. Opens with Ctrl/Cmd+K, or "/" outside a field. */
export function CommandMenu() {
  const { commandOpen, setCommandOpen, model } = useEditor();
  const { revealNode, openSource, setTheme, playFlow } = useEditor();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement | null)?.closest(
        '.cm-editor, input, select, textarea',
      );
      const slash = e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey;
      const shortcut = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k';
      if (!slash && !shortcut) return;
      e.preventDefault();
      const { commandOpen, setCommandOpen } = useEditor.getState();
      setCommandOpen(shortcut ? !commandOpen : true);
    };
    // Captured, because the source editor has its own meaning for Ctrl+K.
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  return (
    <Dialog.Root open={commandOpen} onOpenChange={setCommandOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-20 animate-[fade_160ms_ease-out] bg-black/15" />
        <Dialog.Content
          aria-describedby={undefined}
          className="floating popover fixed inset-x-4 top-[14vh] mx-auto max-w-[560px] p-0"
        >
          <Dialog.Title className="sr-only">Search and commands</Dialog.Title>
          <Command loop>
            <Command.Input
              placeholder="Find a node or run a command"
              className="h-14 w-full border-b border-line bg-transparent px-5 text-[15px] outline-none placeholder:text-muted"
            />
            <Command.List className="max-h-[min(420px,60vh)] overflow-auto p-1.5">
              <Command.Empty className="px-3 py-8 text-center text-muted">
                Nothing matches.
              </Command.Empty>
              {model && model.nodes.length > 0 && (
                <Command.Group heading="Nodes" className={groupClass}>
                  {model.nodes.map((n) => (
                    <Item
                      key={n.id}
                      value={`${n.label} ${n.id} node`}
                      icon={<Square aria-hidden />}
                      onRun={() => revealNode(n.id)}
                    >
                      {n.label || n.id}
                    </Item>
                  ))}
                </Command.Group>
              )}
              <Command.Group heading="Diagram" className={groupClass}>
                <Item value="play flow" icon={<Play aria-hidden />} onRun={() => playFlow()}>
                  Play flow
                </Item>
                <Item
                  value="new blank diagram"
                  icon={<FilePlus2 aria-hidden />}
                  onRun={() => openSource('Untitled', '')}
                >
                  New diagram
                </Item>
                <Item value="open file" icon={<FolderOpen aria-hidden />} onRun={pickFile}>
                  Open file…
                </Item>
                {EXPORTS.map(({ format, name }) => (
                  <Item
                    key={format}
                    value={`export ${name}`}
                    icon={<FileDown aria-hidden />}
                    onRun={() => void exportDiagram(format)}
                  >
                    Export {name}
                  </Item>
                ))}
              </Command.Group>
              <Command.Group heading="Examples" className={groupClass}>
                {EXAMPLES.map((x) => (
                  <Item
                    key={x.id}
                    value={`example ${x.name}`}
                    icon={<Shapes aria-hidden />}
                    onRun={() => openSource(x.name, x.source)}
                  >
                    {x.name}
                  </Item>
                ))}
              </Command.Group>
              <Command.Group heading="Theme" className={groupClass}>
                {THEME_ORDER.map((id) => (
                  <Item
                    key={id}
                    value={`theme ${themes[id].name}`}
                    icon={<Palette aria-hidden />}
                    onRun={() => setTheme(id)}
                  >
                    {themes[id].name}
                  </Item>
                ))}
              </Command.Group>
            </Command.List>
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
