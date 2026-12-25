'use client';

import { Download, FolderOpen, Redo2, Undo2, Workflow, X } from 'lucide-react';
import { useRef } from 'react';
import { serializeModel } from '@flowforge/core';
import { toMermaid } from '@flowforge/parser';
import { themes, type ThemeId } from '@flowforge/renderer';
import { ACCEPTED_FILES } from '../document';
import { downloadBlob, downloadText } from '../download';
import { EXAMPLES } from '../examples';
import { svgToPng } from '../png';
import { useEditor } from '../store';

const selectClass =
  'h-8 rounded-md border border-line bg-panel px-2 text-sm text-ink hover:border-muted';
const buttonClass =
  'inline-flex h-8 items-center gap-1.5 rounded-md border border-line px-2.5 text-sm hover:border-muted disabled:opacity-50';

const SAVE_TEXT = {
  saved: 'Saved in this browser',
  unsaved: 'Saving…',
  unavailable: 'Not saved: this browser blocks storage',
} as const;

interface Props {
  saveStatus: keyof typeof SAVE_TEXT;
  onOpenFile(file: File): Promise<void>;
}

export function Toolbar({ saveStatus, onOpenFile }: Props) {
  const { theme, setTheme, openSource, model, layout, svg, busy, undo, redo, past, future } =
    useEditor();
  const { decisions, notice, notify, clearNotice } = useEditor();
  const filePicker = useRef<HTMLInputElement>(null);

  const exportMermaid = () => {
    if (!model) return;
    const result = toMermaid(model);
    if (!result.ok) {
      const reason = result.diagnostics[0]?.message ?? 'unknown reason';
      return notify(`Could not export Mermaid: ${reason}`, true);
    }
    downloadText('diagram.mmd', result.source, 'text/plain');
    if (result.losses.length > 0 && Object.keys(decisions.accepted).length > 0)
      notify('Exported. Mermaid cannot carry service choices; JSON keeps them.');
  };

  const exportPng = async () => {
    if (!svg || !layout) return;
    try {
      downloadBlob('diagram.png', await svgToPng(svg, layout));
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      notify(`Could not export PNG: ${reason}`, true);
    }
  };

  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b border-line bg-panel px-3">
      <div className="flex items-center gap-2 border-r border-line pr-3">
        <Workflow aria-hidden className="size-[18px] text-accent" />
        <span className="font-semibold">FlowForge</span>
      </div>

      <label className="flex items-center gap-1.5 text-sm text-muted">
        Example
        <select
          className={selectClass}
          value=""
          onChange={(e) => {
            const example = EXAMPLES.find((x) => x.id === e.target.value);
            if (example) openSource(example.source);
          }}
        >
          <option value="" disabled>
            Load…
          </option>
          {EXAMPLES.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      </label>

      <button type="button" className={buttonClass} onClick={() => filePicker.current?.click()}>
        <FolderOpen aria-hidden className="size-3.5" /> Open
      </button>
      <input
        ref={filePicker}
        type="file"
        hidden
        aria-label="Open a diagram file"
        accept={ACCEPTED_FILES}
        onChange={(e) => {
          const file = e.target.files?.[0];
          // Cleared so picking the same file again still fires a change.
          e.target.value = '';
          if (file) void onOpenFile(file);
        }}
      />

      <div className="flex min-w-0 flex-1 items-center gap-2 text-xs text-muted">
        <span aria-live="polite" className="truncate" title={notice?.text}>
          {notice ? (
            <span className={notice.error ? 'text-error' : 'text-ink'}>{notice.text}</span>
          ) : busy ? (
            'Updating…'
          ) : (
            SAVE_TEXT[saveStatus]
          )}
        </span>
        {notice && (
          <button
            type="button"
            aria-label="Dismiss message"
            className="grid size-6 shrink-0 place-items-center rounded hover:bg-line/50"
            onClick={clearNotice}
          >
            <X aria-hidden className="size-3.5" />
          </button>
        )}
      </div>

      <div className="flex gap-1" role="group" aria-label="History">
        <button
          type="button"
          className={buttonClass}
          disabled={past.length === 0}
          onClick={undo}
          aria-label="Undo"
          aria-keyshortcuts="Control+Z Meta+Z"
          title="Undo (Ctrl+Z)"
        >
          <Undo2 aria-hidden className="size-3.5" />
        </button>
        <button
          type="button"
          className={buttonClass}
          disabled={future.length === 0}
          onClick={redo}
          aria-label="Redo"
          aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z Control+Y"
          title="Redo (Ctrl+Shift+Z)"
        >
          <Redo2 aria-hidden className="size-3.5" />
        </button>
      </div>

      <label className="flex items-center gap-1.5 text-sm text-muted">
        Theme
        <select
          className={selectClass}
          value={theme}
          onChange={(e) => setTheme(e.target.value as ThemeId)}
        >
          {(Object.keys(themes) as ThemeId[]).map((id) => (
            <option key={id} value={id}>
              {themes[id].name}
            </option>
          ))}
        </select>
      </label>

      <div className="flex gap-1.5" role="group" aria-label="Export">
        <button
          type="button"
          className={buttonClass}
          disabled={!svg}
          onClick={() => svg && downloadText('diagram.svg', svg, 'image/svg+xml')}
        >
          <Download aria-hidden className="size-3.5" /> SVG
        </button>
        <button type="button" className={buttonClass} disabled={!svg} onClick={exportPng}>
          <Download aria-hidden className="size-3.5" /> PNG
        </button>
        <button type="button" className={buttonClass} disabled={!model} onClick={exportMermaid}>
          <Download aria-hidden className="size-3.5" /> Mermaid
        </button>
        <button
          type="button"
          className={buttonClass}
          disabled={!model}
          onClick={() =>
            model && downloadText('diagram.json', serializeModel(model), 'application/json')
          }
        >
          <Download aria-hidden className="size-3.5" /> JSON
        </button>
      </div>
    </header>
  );
}
