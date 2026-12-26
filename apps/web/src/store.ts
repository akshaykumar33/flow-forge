import { create } from 'zustand';
import type { Diagnostic, GraphModel, Inference } from '@flowforge/core';
import type { LayoutResult } from '@flowforge/layout';
import type { ThemeId, Look } from '@flowforge/renderer';
import type { NamingProfile, Suggestion } from '@flowforge/transforms';
import { EMPTY_DECISIONS, suggestionKey, type Decisions } from './decisions';
import { EXAMPLES } from './examples';
import { EDITOR_LOOK, type Workspace } from './storage';

export type SideTab = 'insert' | 'source' | 'outline' | 'naming';

/** Undo depth; older entries drop off. */
const MAX_HISTORY = 100;

/**
 * One undo step. `source` is present only when the step replaced the whole document, so undoing
 * a decision never touches what the user typed since.
 */
interface Snapshot {
  decisions: Decisions;
  source?: string;
  title?: string;
}

interface PipelineOutput {
  chart?: string;
  model?: GraphModel;
  baseModel?: GraphModel;
  layout?: LayoutResult;
  svg?: string;
  movingSvg?: string;
  /** Logo file per node, for the nodes that show an official logo. */
  logos?: Record<string, string>;
  diagnostics: Diagnostic[];
  suggestions?: Suggestion[];
}

interface EditorState {
  /** Shown above the diagram and used to name exported files. */
  title: string;
  source: string;
  theme: ThemeId;
  /** Whether recognised nodes show an icon for their kind. */
  icons: boolean;
  look: Look;
  /** Whether light moves along the connections. */
  moving: boolean;
  /** The kind of chart, when it is one that is only changed in the source. */
  chart?: string;
  model?: GraphModel;
  /** The model before the naming rule, which previews compare against. */
  baseModel?: GraphModel;
  layout?: LayoutResult;
  svg?: string;
  /** The same drawing with light moving along its connections. */
  movingSvg?: string;
  /** Logo file per node, for the nodes that show an official logo. */
  logos: Record<string, string>;
  diagnostics: Diagnostic[];
  suggestions: Suggestion[];
  decisions: Decisions;
  past: Snapshot[];
  future: Snapshot[];
  busy: boolean;
  /** Every selected node. */
  selectedIds: readonly string[];
  /** The selected node, when there is exactly one. */
  selectedId?: string;
  /** A node or a connection is selected, never both. */
  selectedEdgeId?: string;
  /** The node whose label is being typed on the canvas. */
  renamingId?: string;
  /** Asks the canvas to bring a node into view. A new object each time, so repeats still work. */
  reveal?: { id: string };
  /** Playback follows only what is downstream of this node. */
  flowFrom?: string;
  /** Asks the canvas to play from the beginning. A new object each time, like `reveal`. */
  playRequest?: object;
  /** The node an icon is being chosen for in the library. */
  iconFor?: string;
  /** A new object for every document that is opened, so the canvas knows to show all of it. */
  documentKey: object;
  sideTab: SideTab;
  sidebarOpen: boolean;
  commandOpen: boolean;
  setTitle(title: string): void;
  setSource(source: string): void;
  setTheme(theme: ThemeId): void;
  setIcons(icons: boolean): void;
  setLook(look: Partial<Look>): void;
  setMoving(moving: boolean): void;
  setResult(result: PipelineOutput): void;
  /** Forgets the diagram, for an empty document, so nothing stale can be shown or exported. */
  clearResult(): void;
  setBusy(busy: boolean): void;
  select(id: string | undefined): void;
  selectMany(ids: readonly string[]): void;
  selectEdge(id: string | undefined): void;
  startRename(id: string | undefined): void;
  setIconFor(id: string | undefined): void;
  /** New source from a change made on the canvas. One undo step. */
  applyEdit(source: string): void;
  revealNode(id: string): void;
  /** Shows a tab, opening the sidebar if it is closed. */
  showTab(tab: SideTab): void;
  setSidebarOpen(open: boolean): void;
  setCommandOpen(open: boolean): void;
  setFlowFrom(id: string | undefined): void;
  playFlow(from?: string): void;
  /** Replaces the document. Undoable, so opening a file never loses work. */
  openSource(title: string, source: string, accepted?: Readonly<Record<string, Inference>>): void;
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

  const choose = (ids: readonly string[]) => ({
    selectedIds: ids,
    selectedId: ids.length === 1 ? ids[0] : undefined,
    selectedEdgeId: undefined,
    renamingId: undefined,
    iconFor: undefined,
  });
  /** What is left of the selection in a new version of the diagram. */
  const stillThere = ({ selectedIds }: EditorState, model: GraphModel | undefined) => {
    const ids = selectedIds.filter((id) => model?.nodes.some((n) => n.id === id));
    return { selectedIds: ids, selectedId: ids.length === 1 ? ids[0] : undefined };
  };
  /** Undoing or repeating the opening of a document shows a different one. */
  const reopened = (state: EditorState, { title }: Snapshot) =>
    title !== undefined && title !== state.title ? { documentKey: {} } : {};

  /** The entry that takes the user back to the present state after applying `target`. */
  const inverse = (state: EditorState, target: Snapshot): Snapshot => ({
    decisions: state.decisions,
    ...(target.source !== undefined && { source: state.source, title: state.title }),
  });

  return {
    title: EXAMPLES[0]!.name,
    source: EXAMPLES[0]!.source,
    theme: 'clay',
    icons: true,
    look: EDITOR_LOOK,
    moving: false,
    logos: {},
    diagnostics: [],
    suggestions: [],
    decisions: EMPTY_DECISIONS,
    past: [],
    future: [],
    busy: true,
    selectedIds: [],
    documentKey: {},
    sideTab: 'source',
    sidebarOpen: true,
    commandOpen: false,
    setTitle: (title) => set({ title }),
    setSource: (source) => set({ source }),
    setTheme: (theme) => set({ theme }),
    setIcons: (icons) => set({ icons }),
    setLook: (look) => set((state) => ({ look: { ...state.look, ...look } })),
    setMoving: (moving) => set({ moving }),
    // A failed parse keeps the last good diagram on screen, so a typo never blanks the canvas.
    setResult: ({
      chart,
      model,
      baseModel,
      svg,
      movingSvg,
      layout,
      logos,
      diagnostics,
      suggestions,
    }) =>
      set((state) => ({
        diagnostics,
        busy: false,
        // The canvas needs these to describe the same diagram, so they only change together.
        ...(model &&
          layout &&
          svg !== undefined && {
            chart,
            model,
            baseModel,
            layout,
            svg,
            movingSvg,
            logos: logos ?? {},
          }),
        ...(suggestions && { suggestions }),
        ...stillThere(state, model ?? state.model),
        selectedEdgeId: (model ?? state.model)?.edges.some((e) => e.id === state.selectedEdgeId)
          ? state.selectedEdgeId
          : undefined,
      })),
    clearResult: () =>
      set({
        chart: undefined,
        model: undefined,
        baseModel: undefined,
        layout: undefined,
        svg: undefined,
        movingSvg: undefined,
        logos: {},
        diagnostics: [],
        suggestions: [],
        ...choose([]),
        busy: false,
      }),
    setBusy: (busy) => set({ busy }),
    select: (id) => set(choose(id === undefined ? [] : [id])),
    selectMany: (ids) => set(choose(ids)),
    selectEdge: (selectedEdgeId) => set({ ...choose([]), selectedEdgeId }),
    startRename: (renamingId) => set({ renamingId }),
    setIconFor: (iconFor) =>
      set({ iconFor, ...(iconFor !== undefined && { sideTab: 'insert', sidebarOpen: true }) }),
    applyEdit: (source) =>
      set((state) => ({
        past: [
          ...state.past,
          { decisions: state.decisions, source: state.source, title: state.title },
        ].slice(-MAX_HISTORY),
        future: [],
        source,
      })),
    revealNode: (id) => set({ ...choose([id]), reveal: { id } }),
    showTab: (sideTab) => set({ sideTab, sidebarOpen: true }),
    setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
    setCommandOpen: (commandOpen) => set({ commandOpen }),
    setFlowFrom: (flowFrom) => set({ flowFrom }),
    playFlow: (from) => set({ flowFrom: from, playRequest: {} }),
    openSource: (title, source, accepted = {}) =>
      set((state) => ({
        past: [
          ...state.past,
          { decisions: state.decisions, source: state.source, title: state.title },
        ].slice(-MAX_HISTORY),
        future: [],
        title,
        source,
        // Decisions are keyed by node id, so they must not leak into a different document.
        decisions: { ...EMPTY_DECISIONS, accepted },
        ...choose([]),
        documentKey: {},
        flowFrom: undefined,
      })),
    restore: ({ title, source, theme, icons, look, moving, decisions }) =>
      set({
        title,
        source,
        icons,
        look,
        moving,
        decisions,
        documentKey: {},
        ...(theme && { theme }),
      }),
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
          ...reopened(state, target),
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
          ...reopened(state, target),
          past: [...state.past, inverse(state, target)],
          future: state.future.slice(1),
        };
      }),
  };
});
