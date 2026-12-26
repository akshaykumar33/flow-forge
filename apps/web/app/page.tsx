'use client';

import { useEffect, useRef, useState, type DragEvent } from 'react';
import { Tooltip } from 'radix-ui';
import { Group, Panel, Separator, usePanelRef } from 'react-resizable-panels';
import { Toaster } from 'sonner';
import { FILE_INPUT_ID } from '../src/actions';
import { Canvas } from '../src/components/Canvas';
import { CommandMenu } from '../src/components/CommandMenu';
import { Header } from '../src/components/Header';
import { Sidebar } from '../src/components/Sidebar';
import { ACCEPTED_FILES } from '../src/document';
import { Pipeline } from '../src/pipeline/pipeline';
import { useEditor } from '../src/store';
import { appearanceOf, interfaceColours } from '../src/ui/appearance';
import { useAutosave, useOpenFile } from '../src/useWorkspace';

/** Waits this long after the last keystroke before re-parsing. */
const DEBOUNCE_MS = 250;

export default function EditorPage() {
  const source = useEditor((s) => s.source);
  const theme = useEditor((s) => s.theme);
  const decisions = useEditor((s) => s.decisions);
  const title = useEditor((s) => s.title);
  const icons = useEditor((s) => s.icons);
  const look = useEditor((s) => s.look);
  const sidebarOpen = useEditor((s) => s.sidebarOpen);
  const setSidebarOpen = useEditor((s) => s.setSidebarOpen);
  const pipeline = useRef<Pipeline | undefined>(undefined);

  const saveStatus = useAutosave();
  const openFile = useOpenFile();
  const [dropping, setDropping] = useState(false);

  useEffect(() => {
    pipeline.current = new Pipeline();
    return () => pipeline.current?.dispose();
  }, []);

  useEffect(() => {
    const { setBusy, setResult } = useEditor.getState();
    setBusy(true);
    // Nothing to parse is a starting point, not a mistake.
    if (source.trim() === '') return useEditor.getState().clearResult();
    const timer = setTimeout(async () => {
      const result = await pipeline.current?.run(source, { theme, decisions, title, icons, look });
      if (result) setResult(result);
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [source, theme, decisions, title, icons, look]);

  // Undo and redo of decisions. Inside the source editor and form fields the browser's own
  // text undo applies instead, so typing is never undone by a diagram-level shortcut.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('.cm-editor, input, select, textarea')) return;
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) useEditor.getState().undo();
      else if ((key === 'z' && e.shiftKey) || key === 'y') useEditor.getState().redo();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const appearance = appearanceOf(theme);
  useEffect(() => {
    // On the root element, so menus and dialogs rendered outside this tree follow too.
    const root = document.documentElement;
    root.dataset.appearance = appearance;
    for (const [name, value] of Object.entries(interfaceColours(theme))) {
      root.style.setProperty(`--${name}`, value);
    }
  }, [appearance, theme]);

  // On a narrow screen the source sits above the diagram, and starts closed.
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 47.99rem)');
    const update = () => {
      setNarrow(media.matches);
      setSidebarOpen(!media.matches);
    };
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [setSidebarOpen]);

  const sidebar = usePanelRef();
  useEffect(() => {
    if (sidebarOpen) sidebar.current?.expand();
    else sidebar.current?.collapse();
  }, [sidebarOpen, sidebar, narrow]);

  const hasFiles = (e: DragEvent) => e.dataTransfer.types.includes('Files');

  return (
    <div
      className="relative h-dvh overflow-hidden"
      onDragOver={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        setDropping(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false);
      }}
      // Captured, so the source editor does not also paste the file's text.
      onDropCapture={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        e.stopPropagation();
        setDropping(false);
        const file = e.dataTransfer.files[0];
        if (file) void openFile(file);
      }}
    >
      <Tooltip.Provider delayDuration={500}>
        <input
          id={FILE_INPUT_ID}
          type="file"
          hidden
          aria-label="Open a diagram file"
          accept={ACCEPTED_FILES}
          onChange={(e) => {
            const file = e.target.files?.[0];
            // Cleared so picking the same file again still fires a change.
            e.target.value = '';
            if (file) void openFile(file);
          }}
        />
        <Group orientation={narrow ? 'vertical' : 'horizontal'}>
          <Panel
            panelRef={sidebar}
            id="sidebar"
            collapsible
            collapsedSize={0}
            defaultSize={narrow ? '50%' : 360}
            minSize={narrow ? '30%' : 280}
            maxSize={narrow ? '70%' : '50%'}
            // Hidden from the keyboard and screen readers too, not only squeezed to nothing.
            inert={!sidebarOpen}
            onResize={(size) => {
              const open = size.inPixels > 0;
              if (open !== useEditor.getState().sidebarOpen) setSidebarOpen(open);
            }}
          >
            <Sidebar />
          </Panel>
          <Separator
            aria-label="Resize sidebar"
            className="relative w-px bg-line outline-offset-0 transition-colors hover:bg-accent aria-[orientation=horizontal]:h-px aria-[orientation=horizontal]:w-auto"
          />
          <Panel id="diagram" minSize="30%">
            <main className="flex h-full flex-col bg-page transition-colors duration-300">
              <Header saveStatus={saveStatus} />
              <div className="min-h-0 flex-1">
                <Canvas />
              </div>
            </main>
          </Panel>
        </Group>
        <CommandMenu />
      </Tooltip.Provider>
      <Toaster position="top-center" theme={appearance} closeButton />
      {dropping && (
        <div className="floating pointer-events-none absolute inset-3 z-50 grid place-items-center rounded-2xl font-serif text-2xl">
          Drop to open
        </div>
      )}
    </div>
  );
}
