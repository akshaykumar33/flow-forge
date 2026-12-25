import type { Inference } from '@flowforge/core';
import type { NamingProfile, Suggestion } from '@flowforge/transforms';

/**
 * The user's choices about the diagram. The Mermaid source stays the single source of truth;
 * decisions are keyed by element id and re-applied after every parse, so they survive edits.
 */
export interface Decisions {
  /** Accepted service per node id, recorded with provenance "user". */
  accepted: Readonly<Record<string, Inference>>;
  /** Suggestions dismissed, as `nodeId|value`, so they do not come back after the next edit. */
  ignored: readonly string[];
  /** Naming rule applied to labels. The source text keeps the original labels. */
  naming?: NamingProfile;
}

export const EMPTY_DECISIONS: Decisions = { accepted: {}, ignored: [] };

export const suggestionKey = (s: Suggestion) => `${s.elementId}|${s.inference.value}`;
