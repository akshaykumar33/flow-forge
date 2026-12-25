import type { Diagnostic, GraphModel } from '@flowforge/core';
import { checkReadability, layoutModel, type ELK, type LayoutResult } from '@flowforge/layout';
import { parse } from '@flowforge/parser';
import { recognizeServicesTransform } from '@flowforge/providers';
import {
  glyphBadge,
  glyphFor,
  renderSvg,
  themes,
  type Theme,
  type ThemeId,
} from '@flowforge/renderer';
import {
  applySuggestion,
  namingTransform,
  runTransform,
  type Suggestion,
} from '@flowforge/transforms';
import { iconColour } from '../trace';
import { EMPTY_DECISIONS, suggestionKey, type Decisions } from '../decisions';

export interface PipelineResult {
  model?: GraphModel;
  /** The model before the naming rule. */
  baseModel?: GraphModel;
  layout?: LayoutResult;
  svg?: string;
  diagnostics: Diagnostic[];
  /** Open suggestions: not yet accepted for that node and not ignored. */
  suggestions?: Suggestion[];
}

export interface PipelineOptions {
  theme: ThemeId;
  decisions?: Decisions;
  title?: string;
  /** Draw an icon for the kind of each recognised node. */
  icons?: boolean;
}

/**
 * Source → model → layout → SVG. Mermaid needs the DOM, so parsing runs on the page; ELK's layout
 * engine, the slow step, runs in its own real Web Worker (ADR-0008). Each run gets a sequence
 * number, and results older than the newest request are discarded so fast typing never shows a
 * stale diagram. Every failure becomes a diagnostic; the editor never waits silently.
 */
export class Pipeline {
  private elk: Promise<ELK> | undefined;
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
    { theme, decisions = EMPTY_DECISIONS, title = 'Diagram', icons = false }: PipelineOptions,
  ): Promise<PipelineResult | undefined> {
    const seq = ++this.seq;
    try {
      const parsed = await parse(source);
      if (seq !== this.seq) return undefined;
      if (!parsed.ok) return { diagnostics: parsed.diagnostics };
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
      const result = await this.layout(seq, model, { theme, title, icons }, diagnostics);
      return result && { ...result, baseModel, suggestions };
    } catch (error) {
      if (seq !== this.seq) return undefined;
      return { diagnostics: [failure('pipeline-failed', error)] };
    }
  }

  private async layout(
    seq: number,
    model: GraphModel,
    { theme, title, icons }: { theme: ThemeId; title: string; icons: boolean },
    earlier: Diagnostic[],
  ): Promise<PipelineResult | undefined> {
    try {
      const drawn = icons ? iconsFor(model, themes[theme]) : {};
      const { layout, diagnostics } = await layoutModel(model, {
        elk: await this.loadElk(),
        iconNodeIds: new Set(Object.keys(drawn)),
        iconSize: 30,
      });
      if (seq !== this.seq) return undefined;
      return {
        model,
        svg: renderSvg(model, layout, { theme, title, icons: drawn }),
        layout,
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

/** A generic drawing for every node. Official vendor icons are never bundled (ADR-0007). */
const iconsFor = (model: GraphModel, theme: Theme): Record<string, string> =>
  Object.fromEntries(
    model.nodes.map((node) => [
      node.id,
      glyphBadge(glyphFor(node), iconColour(model, node, theme)),
    ]),
  );

function failure(code: string, error: unknown): Diagnostic {
  const reason = error instanceof Error ? error.message : String(error);
  return {
    severity: 'error',
    code,
    message: `${code === 'layout-failed' ? 'Layout' : 'Processing'} failed: ${reason}`,
  };
}
