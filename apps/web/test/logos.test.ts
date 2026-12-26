import { ICON, type GraphModel } from '@flowforge/core';
import { SERVICES } from '@flowforge/providers';
import { parseGlyph } from '@flowforge/renderer';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  iconFile,
  iconOf,
  logoBadge,
  logoFor,
  type CatalogEntry,
  type LogoIndex,
} from '../src/logos';
// @ts-expect-error a build script, without types
import { collectIcons, collectLogos } from '../scripts/logos.mjs';

let index: LogoIndex;
let files: Map<string, string>;
let catalog: CatalogEntry[];
beforeAll(async () => {
  ({ index, files, catalog } = (await collectLogos()) as {
    index: LogoIndex;
    files: Map<string, string>;
    catalog: CatalogEntry[];
  });
}, 60_000);

function find(label: string, group?: string, inferences: [string, string][] = []) {
  const node = {
    id: 'n',
    label,
    shape: 'rectangle',
    ...(group && { groupId: 'g' }),
    inferences: inferences.map(([key, value]) => ({
      key,
      value,
      confidence: 1,
      provenance: 'user',
      reason: '',
    })),
  } as GraphModel['nodes'][number];
  const model: GraphModel = {
    version: 1,
    diagramType: 'flowchart',
    direction: 'LR',
    nodes: [node],
    edges: [],
    groups: group ? [{ id: 'g', label: group }] : [],
  } as GraphModel;
  return logoFor(model, node, index);
}

describe('the logo library', () => {
  it('lists every logo once, and its label earns that logo on the diagram', () => {
    expect(new Set(catalog.map((c) => c.file)).size).toBe(files.size);
    const wrong = catalog.filter((c) => !c.icon && find(c.label) !== c.file);
    expect(wrong.map((c) => `${c.label}: ${c.file}, not ${find(c.label)}`)).toEqual([]);
  });

  it('can show every logo on any node by name', () => {
    const icons = catalog.map(iconOf);
    expect(icons.filter((icon) => !ICON.test(icon))).toEqual([]);
    expect(icons.map(iconFile)).toEqual(catalog.map((c) => c.file));
  });

  it('can draw every general icon in the colours of the diagram', async () => {
    const icons = (await collectIcons()) as { name: string; words: string; svg: string }[];
    expect(icons.length).toBeGreaterThan(1500);
    expect(icons.filter(({ svg }) => !parseGlyph(svg)).map((i) => i.name)).toEqual([]);
    expect(icons.filter(({ name }) => !ICON.test(`ph:${name}-duotone`))).toEqual([]);
    expect(iconFile('ph:bell-duotone')).toBe('ph/bell.svg');
    expect(iconFile('ph:bell')).toBe('ph/bell.svg');
    expect(iconFile('unknown:bell')).toBeUndefined();
    expect(iconFile('constructor:bell')).toBeUndefined();
  });

  it('writes names the way people do', () => {
    const names = catalog.map((c) => c.name);
    for (const name of ['DynamoDB', 'API Gateway', 'PostgreSQL', 'BigQuery', 'Service Bus']) {
      expect(names).toContain(name);
    }
  });
});

describe('logos', () => {
  it('has an official icon for every service FlowForge recognises', () => {
    const missing = SERVICES.filter((s) => {
      const file = find('', undefined, [['service', s.id]]);
      return !file?.startsWith(`${s.provider}/`);
    });
    // Its set has icons for Entra's features but not for Entra ID itself, so it keeps a drawing.
    expect(missing.map((s) => s.id)).toEqual(['azure.entra-id']);
  });

  it.each([
    ['AWS Step Functions', undefined, 'aws/stepfunctions.svg'],
    ['Amazon S3', undefined, 'aws/simplestorageservice.svg'],
    ['Azure Data Factory', undefined, 'azure/data-factories.svg'],
    ['Google Cloud Build', undefined, 'gcp/cloud-build.svg'],
    ['Step Functions', 'AWS Production', 'aws/stepfunctions.svg'],
    ['Orders PostgreSQL', undefined, 'brands/postgresql.svg'],
    ['GitHub Actions', undefined, 'brands/github-actions.svg'],
    ['Next.js app', undefined, 'brands/nextjs-icon.svg'],
  ])('%s in %s', (label, group, file) => expect(find(label, group)).toBe(file));

  it.each([
    ['Database', undefined],
    ['Step Functions', undefined],
    ['Users', 'Azure Subscription'],
    ['Go to checkout', undefined],
    ['Express delivery', undefined],
    ['Key vault', undefined],
    ['constructor', 'AWS'],
    ['Amazon', undefined],
    ['', undefined],
  ])('does not guess a vendor for %j', (label, group) => {
    expect(find(label, group)).toBeUndefined();
  });

  it('keeps the logo of a renamed node', () => {
    expect(find('prod-cache-01', undefined, [['original-label', 'Redis']])).toBe(
      'brands/redis.svg',
    );
  });

  it('writes files that can be placed at any size, on a tile only where a logo could vanish', () => {
    for (const [file, svg] of files) {
      expect(svg, file).toMatch(/^<svg xmlns="[^"]+" xmlns:xlink="[^"]+" viewBox="[-\d. ]+"/);
    }
    const svg = files.get('brands/github-icon.svg')!;
    expect(logoBadge(svg, 'brands/github-icon.svg', false)).toBe(svg);
    expect(logoBadge(svg, 'brands/github-icon.svg', true)).toContain('fill="#ffffff"');
    expect(logoBadge(svg, 'aws/lambda.svg', true)).toBe(svg);
  });
});
