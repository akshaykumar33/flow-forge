import { InferenceSchema, type Inference } from '@flowforge/core';
import { DEFAULT_MAX_SOURCE_LENGTH } from '@flowforge/parser';
import { themes, type ThemeId } from '@flowforge/renderer';
import type { LabelCase, NamingProfile } from '@flowforge/transforms';
import { EMPTY_DECISIONS, type Decisions } from './decisions';

const KEY = 'flowforge:workspace:v1';

export interface Workspace {
  source: string;
  theme: ThemeId;
  decisions: Decisions;
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** Returns false when the browser refuses (private mode, quota), so the UI can say so. */
export function saveWorkspace(store: Store, workspace: Workspace): boolean {
  try {
    store.setItem(KEY, JSON.stringify(workspace));
    return true;
  } catch {
    return false;
  }
}

/**
 * Reads the saved workspace. Stored data is untrusted (other versions, extensions, hand edits):
 * each part is checked, and a bad part falls back to its default without losing the source.
 */
export function loadWorkspace(store: Store): Workspace | undefined {
  let raw: unknown;
  try {
    raw = JSON.parse(store.getItem(KEY) ?? 'null');
  } catch {
    return undefined;
  }
  if (!isRecord(raw) || typeof raw.source !== 'string') return undefined;
  if (raw.source.length > DEFAULT_MAX_SOURCE_LENGTH) return undefined;
  return {
    source: raw.source,
    theme:
      typeof raw.theme === 'string' && Object.hasOwn(themes, raw.theme)
        ? (raw.theme as ThemeId)
        : 'enterprise-dark',
    decisions: readDecisions(raw.decisions),
  };
}

function readDecisions(raw: unknown): Decisions {
  if (!isRecord(raw)) return EMPTY_DECISIONS;
  const accepted: Record<string, Inference> = {};
  for (const [id, value] of Object.entries(isRecord(raw.accepted) ? raw.accepted : {})) {
    const parsed = InferenceSchema.safeParse(value);
    if (parsed.success) accepted[id] = parsed.data;
  }
  const naming = readNaming(raw.naming);
  return {
    accepted,
    ignored: Array.isArray(raw.ignored) ? raw.ignored.filter((x) => typeof x === 'string') : [],
    ...(naming && { naming }),
  };
}

export const LABEL_CASES: readonly LabelCase[] = ['preserve', 'kebab', 'snake', 'title', 'upper'];

function readNaming(raw: unknown): NamingProfile | undefined {
  if (!isRecord(raw) || typeof raw.template !== 'string') return undefined;
  const text = (key: 'prefix' | 'suffix' | 'env' | 'region') =>
    typeof raw[key] === 'string' ? { [key]: raw[key] } : {};
  return {
    template: raw.template,
    case: LABEL_CASES.find((c) => c === raw.case) ?? 'preserve',
    ...text('prefix'),
    ...text('suffix'),
    ...text('env'),
    ...text('region'),
    ...(Array.isArray(raw.groupIds) && {
      groupIds: raw.groupIds.filter((x) => typeof x === 'string'),
    }),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
