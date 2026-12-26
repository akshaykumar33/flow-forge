import {
  BezierCurve,
  BracketsCurly,
  FileCode,
  FileImage,
  FilmStrip,
  type Icon,
} from '@phosphor-icons/react';
import { serializeModel } from '@flowforge/core';
import { toMermaid } from '@flowforge/parser';
import { toast } from 'sonner';
import { downloadBlob, downloadText } from './download';
import { svgToPng } from './png';
import { useEditor } from './store';

/** A file name any operating system accepts, from the diagram's title. */
export function fileName(title: string, extension: string): string {
  const slug = title
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
  return `${slug || 'diagram'}.${extension}`;
}

const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export type ExportFormat = 'png' | 'svg' | 'moving' | 'mmd' | 'json';

export const EXPORTS: { format: ExportFormat; name: string; hint: string; Icon: Icon }[] = [
  { format: 'png', name: 'PNG image', hint: 'For slides and chat', Icon: FileImage },
  { format: 'svg', name: 'SVG vector', hint: 'Sharp at any size', Icon: BezierCurve },
  { format: 'moving', name: 'Animated SVG', hint: 'Moves in READMEs', Icon: FilmStrip },
  { format: 'mmd', name: 'Mermaid source', hint: 'For docs and READMEs', Icon: FileCode },
  { format: 'json', name: 'FlowForge model', hint: 'Keeps every choice', Icon: BracketsCurly },
];

/** Mermaid's own charts have no model and no animation to export. */
export const exportsFor = (chart: string | undefined) =>
  chart === undefined
    ? EXPORTS
    : EXPORTS.filter(({ format }) => format !== 'json' && format !== 'moving');

export async function exportDiagram(format: ExportFormat): Promise<void> {
  const { title, chart, source, model, svg, movingSvg, layout, decisions } = useEditor.getState();
  if (!model || !svg || !layout) return;
  if (format === 'moving') {
    const file = fileName(title, 'svg').replace(/\.svg$/, '-animated.svg');
    if (movingSvg) downloadText(file, movingSvg, 'image/svg+xml');
    return;
  }
  const name = fileName(title, format);
  if (format === 'svg') return downloadText(name, svg, 'image/svg+xml');
  if (format === 'json') return downloadText(name, serializeModel(model), 'application/json');
  if (format === 'png') {
    try {
      downloadBlob(name, await svgToPng(svg, layout));
    } catch (error) {
      toast.error(`Could not export PNG: ${reasonOf(error)}`);
    }
    return;
  }
  if (chart !== undefined) return downloadText(name, source, 'text/plain');
  const result = toMermaid(model);
  if (!result.ok) {
    toast.error(`Could not export Mermaid: ${result.diagnostics[0]?.message ?? 'unknown reason'}`);
    return;
  }
  downloadText(name, result.source, 'text/plain');
  if (result.losses.length > 0 && Object.keys(decisions.accepted).length > 0) {
    toast('Mermaid cannot carry service choices. The FlowForge model keeps them.');
  }
}

export const FILE_INPUT_ID = 'open-file';
export const pickFile = () => document.getElementById(FILE_INPUT_ID)?.click();
