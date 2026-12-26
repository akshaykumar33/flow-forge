import type { Diagnostic, GraphModel } from '@flowforge/core';
import { checkReadability, layoutModel, type ELK, type LayoutResult } from '@flowforge/layout';
import { parse } from '@flowforge/parser';
import { recognizeServicesTransform } from '@flowforge/providers';
import {
  DEFAULT_LOOK,
  glyphBadge,
  glyphFor,
  parseGlyph,
  nodeColours,
  renderSvg,
  themes,
  type Look,
  type ThemeId,
} from '@flowforge/renderer';
import {
  applySuggestion,
  namingTransform,
  runTransform,
  type Suggestion,
} from '@flowforge/transforms';
import { chartOf } from '../charts';
import { isGeneralIcon, logoBadge, LogoLibrary } from '../logos';
import { iconColour } from '../trace';
import { appearanceOf } from '../ui/appearance';
import { EMPTY_DECISIONS, suggestionKey, type Decisions } from '../decisions';

export interface PipelineResult {
  /** The kind of chart, when Mermaid drew it and there is nothing to edit on the canvas. */
  chart?: string;
  model?: GraphModel;
  /** The model before the naming rule. */
  baseModel?: GraphModel;
  layout?: LayoutResult;
  svg?: string;
  /** The same drawing with light moving along its connections. */
  movingSvg?: string;
  /** Logo file per node, for the nodes that show an official logo. */
  logos?: Record<string, string>;
  diagnostics: Diagnostic[];
  /** Open suggestions: not yet accepted for that node and not ignored. */
  suggestions?: Suggestion[];
}

export interface PipelineOptions {
  theme: ThemeId;
  decisions?: Decisions;
  title?: string;
  /** Draw an official logo, or else a generic icon, on every node. */
  icons?: boolean;
  look?: Look;
}

/**
 * Source → model → layout → SVG. Mermaid needs the DOM, so parsing runs on the page; ELK's layout
 * engine, the slow step, runs in its own real Web Worker (ADR-0008). Each run gets a sequence
 * number, and results older than the newest request are discarded so fast typing never shows a
 * stale diagram. Every failure becomes a diagnostic; the editor never waits silently.
 */
export class Pipeline {
  private elk: Promise<ELK> | undefined;
  private readonly library = new LogoLibrary();
  private seq = 0;

  private loadElk(): Promise<ELK> {
    this.elk ??= import('elkjs/lib/elk-api.js').then((mod) => {
      const m = mod as unknown as { default?: unknown };
      const ElkApi = (typeof m.default === 'function'
        ? m.default
        : mod) as unknown as new (options: { workerUrl: string }) => ELK;
      // Copied to public/ at build time with its licence notice (scripts/copy-elk-worker.mjs).
      return new ElkApi({
        workerUrl: new URL('vendor/elk/elk-worker.min.js', document.baseURI).href,
      });
    });
    return this.elk;
  }

  /** Resolves with `undefined` when a newer run has started meanwhile. */
  async run(
    source: string,
    {
      theme,
      decisions = EMPTY_DECISIONS,
      title = 'Diagram',
      icons = false,
      look = DEFAULT_LOOK,
    }: PipelineOptions,
  ): Promise<PipelineResult | undefined> {
    const seq = ++this.seq;
    try {
      const parsed = await parse(source);
      if (seq !== this.seq) return undefined;
      if (!parsed.ok) {
        if (parsed.diagnostics[0]?.code !== 'diagram-type-unsupported') {
          return { diagnostics: parsed.diagnostics };
        }
        const chart = await chartOf(source, theme);
        return seq === this.seq ? { ...chart, suggestions: [] } : undefined;
      }
      // Certain service recognitions feed the inspector; uncertain ones are suggestions.
      const recognised = runTransform(recognizeServicesTransform, parsed.model, {});
      let model = recognised.ok ? recognised.model : parsed.model;
      // Re-apply what the user accepted; decisions for nodes no longer in the source are kept but
      // unused, so deleting and restoring a node brings its decision back.
      const present = new Set(model.nodes.map((n) => n.id));
      for (const [elementId, inference] of Object.entries(decisions.accepted)) {
        if (!present.has(elementId)) continue;
        model = applySuggestion(model, { transformId: 'user', elementId, inference });
      }
      const ignored = new Set(decisions.ignored);
      const suggestions = (recognised.ok ? recognised.suggestions : []).filter(
        (s) => !(s.elementId in decisions.accepted) && !ignored.has(suggestionKey(s)),
      );
      const baseModel = model;
      const diagnostics = [...parsed.diagnostics];
      if (decisions.naming) {
        const named = runTransform(namingTransform, model, decisions.naming);
        diagnostics.push(...named.diagnostics);
        // A rule that no longer fits leaves the labels alone and says why.
        if (named.ok) model = named.model;
      }
      const result = await this.layout(seq, model, { theme, title, icons, look }, diagnostics);
      return result && { ...result, baseModel, suggestions };
    } catch (error) {
      if (seq !== this.seq) return undefined;
      return { diagnostics: [failure('pipeline-failed', error)] };
    }
  }

  private async layout(
    seq: number,
    model: GraphModel,
    { theme, title, icons, look }: Required<Omit<PipelineOptions, 'decisions'>>,
    earlier: Diagnostic[],
  ): Promise<PipelineResult | undefined> {
    try {
      const logos = icons ? await this.library.forModel(model) : new Map<string, never>();
      if (seq !== this.seq) return undefined;
      const drawn = icons ? iconsFor(model, theme, logos, look.fill) : {};
      const { layout, diagnostics } = await layoutModel(model, {
        elk: await this.loadElk(),
        iconNodeIds: new Set(Object.keys(drawn)),
        iconSize: 30,
      });
      if (seq !== this.seq) return undefined;
      const options = { theme, title, icons: drawn, ...look };
      return {
        model,
        svg: renderSvg(model, layout, options),
        movingSvg: renderSvg(model, layout, { ...options, animate: true }),
        layout,
        logos: Object.fromEntries([...logos].map(([id, { file }]) => [id, file])),
        diagnostics: [...earlier, ...diagnostics, ...checkReadability(model, layout)],
      };
    } catch (error) {
      if (seq !== this.seq) return undefined;
      return { model, diagnostics: [...earlier, failure('layout-failed', error)] };
    }
  }

  dispose(): void {
    // Invalidate in-flight runs; ELK's worker is released with the page.
    this.seq++;
  }
}

/** The product's own logo where the diagram names one, and a generic drawing everywhere else. */
function iconsFor(
  model: GraphModel,
  theme: ThemeId,
  logos: ReadonlyMap<string, { file: string; svg: string }>,
  fill: Look['fill'],
): Record<string, string> {
  const dark = appearanceOf(theme) === 'dark';
  return Object.fromEntries(
    model.nodes.map((node) => {
      const logo = logos.get(node.id);
      const general = logo && isGeneralIcon(logo.file) ? parseGlyph(logo.svg) : undefined;
      return [
        node.id,
        logo && !isGeneralIcon(logo.file)
          ? logoBadge(logo.svg, logo.file, dark, fill === 'solid')
          : glyphBadge(
              general ?? glyphFor(node),
              fill === 'solid'
                ? nodeColours(themes[theme], node, fill).text
                : iconColour(model, node, themes[theme]),
            ),
      ];
    }),
  );
}

function failure(code: string, error: unknown): Diagnostic {
  const reason = error instanceof Error ? error.message : String(error);
  return {
    severity: 'error',
    code,
    message: `${code === 'layout-failed' ? 'Layout' : 'Processing'} failed: ${reason}`,
  };
}
