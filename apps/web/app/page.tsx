'use client';

import { useEffect, useRef, useState, type DragEvent } from 'react';
import { BottomPanel } from '../src/components/BottomPanel';
import { Canvas } from '../src/components/Canvas';
import { Inspector } from '../src/components/Inspector';
import { Outline } from '../src/components/Outline';
import { Toolbar } from '../src/components/Toolbar';
import { Pipeline } from '../src/pipeline/pipeline';
import { useEditor } from '../src/store';
import { useAutosave, useOpenFile } from '../src/useWorkspace';

/** Waits this long after the last keystroke before re-parsing. */
const DEBOUNCE_MS = 250;

export default function EditorPage() {
  const source = useEditor((s) => s.source);
  const theme = useEditor((s) => s.theme);
  const decisions = useEditor((s) => s.decisions);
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
    const timer = setTimeout(async () => {
      const result = await pipeline.current?.run(source, theme, decisions);
      if (result) setResult(result);
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [source, theme, decisions]);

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

  const hasFiles = (e: DragEvent) => e.dataTransfer.types.includes('Files');

  return (
    <div
      className="relative flex h-screen flex-col overflow-hidden"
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
      <Toolbar saveStatus={saveStatus} onOpenFile={openFile} />
      <div className="flex min-h-0 flex-1">
        <Outline />
        <Canvas />
        <Inspector />
      </div>
      <BottomPanel />
      {dropping && (
        <div className="pointer-events-none absolute inset-2 z-10 grid place-items-center rounded-lg border-2 border-dashed border-accent bg-ground/80 text-lg font-semibold">
          Drop to open
        </div>
      )}
    </div>
  );
}
