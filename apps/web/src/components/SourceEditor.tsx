'use client';

import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { setDiagnostics } from '@codemirror/lint';
import { EditorState, type Extension, Transaction } from '@codemirror/state';
import { EditorView, keymap, lineNumbers } from '@codemirror/view';
import { useEffect, useRef } from 'react';
import { mermaidLanguage } from '../mermaidLanguage';
import { useEditor } from '../store';

/** Fired by the problems list; the editor moves its cursor to the line and takes focus. */
export const GOTO_LINE_EVENT = 'flowforge:goto-line';

const theme = EditorView.theme({
  '&': { height: '100%', fontSize: '12.5px', backgroundColor: 'transparent', color: 'var(--ink)' },
  // Ligatures would turn --> into an arrow glyph and hide the real Mermaid syntax.
  '.cm-content': {
    fontFamily: 'var(--font-mono)',
    fontVariantLigatures: 'none',
    padding: '4px 0 24px',
    caretColor: 'var(--accent)',
  },
  '.cm-gutters': {
    backgroundColor: 'transparent',
    color: 'color-mix(in srgb, var(--muted) 75%, transparent)',
    border: 'none',
    paddingRight: '4px',
  },
  '.cm-activeLine, .cm-activeLineGutter': {
    backgroundColor: 'transparent',
  },
  '.cm-scroller': { lineHeight: '1.75' },
  '&.cm-focused': { outline: 'none' },
});

export function SourceEditor() {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | undefined>(undefined);
  const source = useEditor((s) => s.source);
  const setSource = useEditor((s) => s.setSource);
  const extensions = useRef<Extension>([]);

  useEffect(() => {
    extensions.current = [
      lineNumbers(),
      history(),
      keymap.of([...defaultKeymap, ...historyKeymap]),
      theme,
      mermaidLanguage,
      EditorView.lineWrapping,
      EditorView.contentAttributes.of({ 'aria-label': 'Mermaid source' }),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) setSource(update.state.doc.toString());
      }),
    ];
    const editor = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: useEditor.getState().source,
        extensions: extensions.current,
      }),
    });
    view.current = editor;

    const gotoLine = (event: Event) => {
      const line = (event as CustomEvent<number>).detail;
      const doc = editor.state.doc;
      const target = doc.line(Math.min(Math.max(line, 1), doc.lines));
      editor.dispatch({ selection: { anchor: target.from }, scrollIntoView: true });
      editor.focus();
    };
    window.addEventListener(GOTO_LINE_EVENT, gotoLine);
    return () => {
      window.removeEventListener(GOTO_LINE_EVENT, gotoLine);
      editor.destroy();
    };
  }, [setSource]);

  // External changes (opening a file, undoing that) replace the document; the editor's own typing
  // does not loop back because the text is then already equal. Text undo starts afresh, so it
  // never mixes two documents; the toolbar's undo brings the previous document back.
  useEffect(() => {
    const editor = view.current;
    const old = editor?.state.doc.toString();
    if (!editor || old === undefined || old === source) return;
    let from = 0;
    while (from < old.length && old[from] === source[from]) from++;
    let kept = 0;
    const most = Math.min(old.length, source.length) - from;
    while (kept < most && old.at(-1 - kept) === source.at(-1 - kept)) kept++;
    // A change made on the canvas touches a line or two: keep the place, and show the change.
    if (from + kept > old.length / 2) {
      const insert = source.slice(from, source.length - kept);
      editor.dispatch({
        changes: { from, to: old.length - kept, insert },
        annotations: Transaction.addToHistory.of(false),
        effects: EditorView.scrollIntoView(from + insert.length),
      });
      return;
    }
    editor.setState(EditorState.create({ doc: source, extensions: extensions.current }));
  }, [source]);

  // Mark the lines the parser complained about, in the text itself.
  const problems = useEditor((s) => s.diagnostics);
  useEffect(() => {
    const editor = view.current;
    if (!editor) return;
    const { doc } = editor.state;
    const marks = problems.flatMap((d) => {
      if (!d.range || d.severity === 'info' || d.range.startLine > doc.lines) return [];
      const line = doc.line(d.range.startLine);
      return [{ from: line.from, to: line.to, severity: d.severity, message: d.message }];
    });
    editor.dispatch(setDiagnostics(editor.state, marks));
  }, [problems]);

  return <div ref={host} className="h-full overflow-auto" />;
}
