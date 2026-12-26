import { InferenceSchema, type Inference } from '@flowforge/core';
import { DEFAULT_MAX_SOURCE_LENGTH } from '@flowforge/parser';
import { CONNECTORS, FILLS, FINISHES, themes, type Look, type ThemeId } from '@flowforge/renderer';
import type { LabelCase, NamingProfile } from '@flowforge/transforms';
import { EMPTY_DECISIONS, type Decisions } from './decisions';

const KEY = 'flowforge:workspace:v3';
/** Earlier looks, newest first. Their themes were chosen for a different interface, so only the
 * work is kept. */
const OLD_KEYS = ['flowforge:workspace:v2', 'flowforge:workspace:v1'];
const MAX_TITLE = 200;

export const EDITOR_LOOK: Look = { connectors: 'rounded', fill: 'plain', finish: 'flat' };

export interface Workspace {
  title: string;
  source: string;
  /** Absent when nothing usable was stored; the editor then follows the system's appearance. */
  theme?: ThemeId;
  /** Whether recognised nodes show an icon. */
  icons: boolean;
  look: Look;
  /** Whether light moves along the connections. */
  moving: boolean;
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
  let current = true;
  try {
    raw = JSON.parse(store.getItem(KEY) ?? 'null');
    if (raw === null) {
      const old = OLD_KEYS.map((key) => store.getItem(key)).find((text) => text !== null);
      raw = JSON.parse(old ?? 'null');
      current = false;
    }
  } catch {
    return undefined;
  }
  if (!isRecord(raw) || typeof raw.source !== 'string') return undefined;
  if (raw.source.length > DEFAULT_MAX_SOURCE_LENGTH) return undefined;
  const theme = current && typeof raw.theme === 'string' ? raw.theme : '';
  return {
    title: typeof raw.title === 'string' ? raw.title.slice(0, MAX_TITLE) : 'Untitled',
    source: raw.source,
    ...(Object.hasOwn(themes, theme) && { theme: theme as ThemeId }),
    icons: raw.icons !== false,
    look: readLook(raw.look),
    moving: raw.moving === true,
    decisions: readDecisions(raw.decisions),
  };
}

function readLook(raw: unknown): Look {
  const saved = isRecord(raw) ? raw : {};
  const pick = <T>(allowed: readonly T[], value: unknown, fallback: T) =>
    allowed.find((a) => a === value) ?? fallback;
  return {
    connectors: pick(CONNECTORS, saved.connectors, EDITOR_LOOK.connectors),
    fill: pick(FILLS, saved.fill, EDITOR_LOOK.fill),
    finish: pick(FINISHES, saved.finish, EDITOR_LOOK.finish),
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
