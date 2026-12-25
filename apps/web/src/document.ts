import { deserializeModel, type Inference } from '@flowforge/core';
import { DEFAULT_MAX_SOURCE_LENGTH, toMermaid } from '@flowforge/parser';
import { serviceById } from '@flowforge/providers';

export const ACCEPTED_FILES = '.mmd,.mermaid,.md,.markdown,.txt,.json';

/** Checked before reading, so a huge file is never loaded into memory. */
export const MAX_FILE_BYTES = 10 * 1024 * 1024;

export type OpenResult =
  | { ok: true; source: string; accepted: Record<string, Inference>; note?: string }
  | { ok: false; message: string };

/**
 * Turns a file's text into Mermaid source. A FlowForge JSON model is converted back to Mermaid,
 * bringing along the services its author confirmed; Markdown yields its first Mermaid block.
 * Anything left out is said in `note`, never dropped silently.
 */
export function openDocument(name: string, text: string): OpenResult {
  if (text.length > DEFAULT_MAX_SOURCE_LENGTH) {
    return { ok: false, message: `${name} is too large to open (limit 1 million characters).` };
  }
  // Editors on Windows may prefix a byte-order mark, which Mermaid and JSON both reject.
  const clean = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  if (/\.json$/i.test(name)) return openModel(name, clean);
  if (/\.(md|markdown)$/i.test(name)) return openMarkdown(name, clean);
  if (clean.trim() === '') return { ok: false, message: `${name} is empty.` };
  return { ok: true, source: clean, accepted: {} };
}

function openModel(name: string, json: string): OpenResult {
  const loaded = deserializeModel(json);
  if (!loaded.ok) {
    const reason = loaded.diagnostics[0]?.message ?? 'unknown format';
    return { ok: false, message: `${name} is not a FlowForge model: ${reason}` };
  }
  const emitted = toMermaid(loaded.model);
  if (!emitted.ok) {
    const reason = emitted.diagnostics[0]?.message ?? 'unknown reason';
    return { ok: false, message: `${name} cannot be written as Mermaid: ${reason}` };
  }
  const accepted: Record<string, Inference> = {};
  for (const node of loaded.model.nodes) {
    const choice = node.inferences.find((i) => i.provenance === 'user' && serviceById(i.value));
    if (choice) accepted[node.id] = choice;
  }
  return { ok: true, source: emitted.source, accepted };
}

function openMarkdown(name: string, markdown: string): OpenResult {
  const blocks = [
    ...markdown.matchAll(/^ {0,3}(`{3,}|~{3,}) *mermaid\b[^\n]*\n([\s\S]*?)^ {0,3}\1/gim),
  ];
  const first = blocks[0]?.[2];
  if (first === undefined) return { ok: false, message: `${name} has no Mermaid code block.` };
  return {
    ok: true,
    source: first,
    accepted: {},
    ...(blocks.length > 1 && { note: `Opened the first of ${blocks.length} diagrams in ${name}.` }),
  };
}
