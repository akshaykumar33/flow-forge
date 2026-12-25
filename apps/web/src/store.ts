import { create } from 'zustand';
import type { Diagnostic, GraphModel, Inference } from '@flowforge/core';
import type { LayoutResult } from '@flowforge/layout';
import type { ThemeId } from '@flowforge/renderer';
import type { NamingProfile, Suggestion } from '@flowforge/transforms';
import { EMPTY_DECISIONS, suggestionKey, type Decisions } from './decisions';
import { EXAMPLES } from './examples';
import type { Workspace } from './storage';

export type BottomTab = 'source' | 'naming' | 'problems';

/** Undo depth; older entries drop off. */
const MAX_HISTORY = 100;

/**
 * One undo step. `source` is present only when the step replaced the whole document, so undoing
 * a decision never touches what the user typed since.
 */
interface Snapshot {
  decisions: Decisions;
  source?: string;
}

interface PipelineOutput {
  model?: GraphModel;
  baseModel?: GraphModel;
  layout?: LayoutResult;
  svg?: string;
  diagnostics: Diagnostic[];
  suggestions?: Suggestion[];
}

interface EditorState {
  source: string;
  theme: ThemeId;
  model?: GraphModel;
  /** The model before the naming rule, which previews compare against. */
  baseModel?: GraphModel;
  layout?: LayoutResult;
  svg?: string;
  diagnostics: Diagnostic[];
  suggestions: Suggestion[];
  decisions: Decisions;
  past: Snapshot[];
  future: Snapshot[];
  busy: boolean;
  selectedId?: string;
  /** Asks the canvas to bring a node into view. A new object each time, so repeats still work. */
  reveal?: { id: string };
  /** Short message for the user, for example why a file could not be opened. */
  notice?: { text: string; error: boolean };
  bottomTab: BottomTab;
  setSource(source: string): void;
  setTheme(theme: ThemeId): void;
  setResult(result: PipelineOutput): void;
  setBusy(busy: boolean): void;
  select(id: string | undefined): void;
  revealNode(id: string): void;
  setBottomTab(tab: BottomTab): void;
  notify(text: string, error?: boolean): void;
  clearNotice(): void;
  /** Replaces the document. Undoable, so opening a file never loses work. */
  openSource(source: string, accepted?: Readonly<Record<string, Inference>>): void;
  /** Restores a saved session on start-up. */
  restore(workspace: Workspace): void;
  setNaming(naming: NamingProfile | undefined): void;
  accept(suggestion: Suggestion): void;
  ignore(suggestion: Suggestion): void;
  undo(): void;
  redo(): void;
}

export const useEditor = create<EditorState>((set) => {
  /** Records a new decision state; a fresh change clears the redo stack, as in any editor. */
  const decide = (next: (d: Decisions) => Decisions) =>
    set((state) => ({
      past: [...state.past, { decisions: state.decisions }].slice(-MAX_HISTORY),
      future: [],
      decisions: next(state.decisions),
    }));

  /** The entry that takes the user back to the present state after applying `target`. */
  const inverse = (state: EditorState, target: Snapshot): Snapshot => ({
    decisions: state.decisions,
    ...(target.source !== undefined && { source: state.source }),
  });

  return {
    source: EXAMPLES[0]!.source,
    theme: 'enterprise-dark',
    diagnostics: [],
    suggestions: [],
    decisions: EMPTY_DECISIONS,
    past: [],
    future: [],
    busy: true,
    bottomTab: 'source',
    setSource: (source) => set({ source }),
    setTheme: (theme) => set({ theme }),
    // A failed parse keeps the last good diagram on screen, so a typo never blanks the canvas.
    setResult: ({ model, baseModel, svg, layout, diagnostics, suggestions }) =>
      set((state) => ({
        diagnostics,
        busy: false,
        // The canvas needs these to describe the same diagram, so they only change together.
        ...(model && layout && svg !== undefined && { model, baseModel, layout, svg }),
        ...(suggestions && { suggestions }),
        selectedId: (model ?? state.model)?.nodes.some((n) => n.id === state.selectedId)
          ? state.selectedId
          : undefined,
      })),
    setBusy: (busy) => set({ busy }),
    select: (selectedId) => set({ selectedId }),
    revealNode: (id) => set({ selectedId: id, reveal: { id } }),
    setBottomTab: (bottomTab) => set({ bottomTab }),
    notify: (text, error = false) => set({ notice: { text, error } }),
    clearNotice: () => set({ notice: undefined }),
    openSource: (source, accepted = {}) =>
      set((state) => ({
        past: [...state.past, { decisions: state.decisions, source: state.source }].slice(
          -MAX_HISTORY,
        ),
        future: [],
        source,
        // Decisions are keyed by node id, so they must not leak into a different document.
        decisions: { ...EMPTY_DECISIONS, accepted },
        selectedId: undefined,
        notice: undefined,
      })),
    restore: ({ source, theme, decisions }) => set({ source, theme, decisions }),
    setNaming: (naming) =>
      decide(({ naming: _previous, ...rest }) => (naming ? { ...rest, naming } : rest)),
    accept: (s) =>
      decide((d) => ({
        ...d,
        accepted: { ...d.accepted, [s.elementId]: { ...s.inference, provenance: 'user' } },
      })),
    ignore: (s) => decide((d) => ({ ...d, ignored: [...d.ignored, suggestionKey(s)] })),
    undo: () =>
      set((state) => {
        const target = state.past.at(-1);
        if (!target) return state;
        return {
          ...target,
          past: state.past.slice(0, -1),
          future: [inverse(state, target), ...state.future],
        };
      }),
    redo: () =>
      set((state) => {
        const target = state.future[0];
        if (!target) return state;
        return {
          ...target,
          past: [...state.past, inverse(state, target)],
          future: state.future.slice(1),
        };
      }),
  };
});
