import type { GraphModel } from '@flowforge/core';
import { serviceById, type ProviderId } from '@flowforge/providers';
import { glyphForLabel } from '@flowforge/renderer';
import { toast } from 'sonner';

/** Written by scripts/copy-logos.mjs: names to files under vendor/logos/. */
export interface LogoIndex extends Record<ProviderId, Record<string, string>> {
  brands: Record<string, string>;
}
type Node = GraphModel['nodes'][number];

/** Must match `logoKey` in scripts/logos.mjs. */
const logoKey = (words: string) =>
  words
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .replace(/ies$/, 'y')
    .replace(/s$/, '');

const own = (map: Record<string, string>, key: string) =>
  Object.hasOwn(map, key) ? map[key] : undefined;
const wordsOf = (text: string) => text.toLowerCase().match(/[a-z0-9]+/g) ?? [];

const PROVIDER_WORDS: Readonly<Record<ProviderId, RegExp>> = {
  azure: /^(?:microsoft )?azure\b/,
  aws: /^(?:aws|amazon)\b/,
  gcp: /^(?:gcp|google cloud|google)\b/,
};
const PROVIDERS = Object.keys(PROVIDER_WORDS) as ProviderId[];

/** The longest run of words with a logo; of equally long ones, the last. */
function longest(words: readonly string[], find: (phrase: string) => string | undefined) {
  for (let size = Math.min(words.length, 12); size > 0; size--) {
    for (let start = words.length - size; start >= 0; start--) {
      const file = find(words.slice(start, start + size).join(' '));
      if (file) return file;
    }
  }
  return undefined;
}

/** The provider a surrounding group is named after, as in "AWS Production". */
function groupProvider(model: GraphModel, node: Node): ProviderId | undefined {
  for (let id = node.groupId; id !== undefined;) {
    const group = model.groups.find((g) => g.id === id);
    const words = ` ${wordsOf(group?.label ?? '').join(' ')} `;
    const named = PROVIDERS.filter((p) =>
      p === 'gcp' ? / (?:gcp|google cloud) /.test(words) : words.includes(` ${p} `),
    );
    if (named.length === 1) return named[0];
    id = group?.parentId;
  }
  return undefined;
}

/**
 * The logo file for a node, only when the diagram names the product: a recognised service, a label
 * that starts with its provider, a brand in the label, or a whole service name inside a group named
 * after the provider. "Database" never becomes one vendor's database.
 */
export function logoFor(model: GraphModel, node: Node, index: LogoIndex): string | undefined {
  const value = (key: string) => node.inferences.find((i) => i.key === key)?.value;
  const service = serviceById(value('service') ?? '');
  if (service) {
    for (const name of [service.name, ...service.aliases]) {
      const bare = wordsOf(name).join(' ').replace(PROVIDER_WORDS[service.provider], '');
      const file = own(index[service.provider], logoKey(bare));
      if (file) return file;
    }
  }
  // A renamed node keeps the logo its real name earned.
  const words = wordsOf(value('original-label') ?? node.label);
  const label = words.join(' ');

  const brand = longest(words, (phrase) => own(index.brands, phrase));
  for (const provider of PROVIDERS) {
    const bare = label.replace(PROVIDER_WORDS[provider], '').trim();
    if (bare === label || !bare) continue;
    const file = longest(bare.split(' '), (phrase) => own(index[provider], logoKey(phrase)));
    if (file) return file;
  }
  if (brand) return brand;

  const provider = groupProvider(model, node);
  // One everyday word ("Users", "Monitor") is too little to call it a vendor's product.
  if (!provider || (words.length === 1 && glyphForLabel(label))) return undefined;
  return own(index[provider], logoKey(label));
}

/**
 * A logo as `RenderOptions.icons` wants it: unaltered, on a white tile where it could vanish. That
 * is every logo on a node filled with a strong colour, and brand logos on dark themes.
 */
export function logoBadge(svg: string, file: string, dark: boolean, onColour = false): string {
  if (!onColour && (!dark || !file.startsWith('brands/'))) return svg;
  const placed = svg.replace('<svg ', '<svg x="5" y="5" width="22" height="22" ');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#ffffff"/>${placed}</svg>`;
}

/** One entry of the shape library, written by scripts/copy-logos.mjs. */
export interface CatalogEntry {
  set: ProviderId | 'brands';
  name: string;
  /** A node with this label shows this logo. */
  label: string;
  file: string;
  /** For logos no label earns by itself: the name to write in the source. */
  icon?: string;
}

/** A general icon and the words that find it. */
export type IconEntry = readonly [name: string, words: string, section: string];

const FOLDERS: Readonly<Record<string, string>> = {
  ph: 'ph',
  logos: 'brands',
  aws: 'aws',
  azure: 'azure',
  gcp: 'gcp',
};

/** The file for an icon named in the source, such as `ph:bell-duotone`. */
export function iconFile(icon: string): string | undefined {
  const [pack, name] = icon.split(':') as [string, string];
  const folder = Object.hasOwn(FOLDERS, pack) ? FOLDERS[pack] : undefined;
  // Phosphor names end in their weight. FlowForge draws them all in one, so icons match.
  const file = pack === 'ph' ? name.replace(/-(?:thin|light|bold|fill|duotone)$/, '') : name;
  return folder && `${folder}/${file}.svg`;
}

/** What to write in the source to show this logo on any node. */
export const iconOf = ({ file, icon }: CatalogEntry) =>
  icon ??
  file
    .replace(/\.svg$/, '')
    .replace(/^(\w+)\//, (_, set) => `${set === 'brands' ? 'logos' : set}:`);

/** General icons take the diagram's colours. Logos keep their own. */
export const isGeneralIcon = (file: string) => file.startsWith('ph/');

interface Catalog {
  logos: CatalogEntry[];
  icons: IconEntry[];
}
let catalog: Promise<Catalog> | undefined;

/** Every logo and icon there is, loaded when first asked for. */
export function loadCatalog(): Promise<Catalog> {
  const list = async (file: string) => {
    const response = await fetch(logoUrl(file));
    if (!response.ok) throw new Error(`${file} did not load (${response.status}).`);
    return response.json() as Promise<unknown>;
  };
  catalog ??= Promise.all([list('catalog.json'), list('icons.json')]).then(([logos, icons]) => ({
    logos: logos as CatalogEntry[],
    icons: icons as IconEntry[],
  }));
  catalog.catch(() => (catalog = undefined));
  return catalog;
}

export const logoUrl = (file: string) => new URL(`vendor/logos/${file}`, document.baseURI).href;

/** Fetches the index once and each logo once. Anything that fails is simply left out. */
export class LogoLibrary {
  private index: Promise<LogoIndex | undefined> | undefined;
  private readonly files = new Map<string, Promise<string | undefined>>();

  private async text(file: string): Promise<string | undefined> {
    try {
      const response = await fetch(logoUrl(file));
      return response.ok ? await response.text() : undefined;
    } catch {
      // Nothing answered. Said once, however many pictures are missing.
      toast.error('Icons cannot load, because FlowForge is not reachable. Your diagram is safe.', {
        id: 'icons-offline',
      });
      return undefined;
    }
  }

  private load(file: string): Promise<string | undefined> {
    let loading = this.files.get(file);
    if (!loading) {
      loading = this.text(file).then((svg) => {
        // Not remembered, so a dropped connection can recover on the next edit.
        if (svg === undefined) this.files.delete(file);
        return svg;
      });
      this.files.set(file, loading);
    }
    return loading;
  }

  /** File and SVG for each node with a logo. */
  async forModel(model: GraphModel): Promise<Map<string, { file: string; svg: string }>> {
    this.index ??= this.text('index.json').then((json) => {
      if (json === undefined) this.index = undefined;
      return json === undefined ? undefined : (JSON.parse(json) as LogoIndex);
    });
    const index = await this.index;
    const found = new Map<string, { file: string; svg: string }>();
    await Promise.all(
      model.nodes.map(async (node) => {
        // What the source asks for by name comes first. If there is no such icon, guess as usual.
        for (const file of [
          node.icon && iconFile(node.icon),
          index && logoFor(model, node, index),
        ]) {
          const svg = file && (await this.load(file));
          if (!file || !svg) continue;
          found.set(node.id, { file, svg });
          return;
        }
      }),
    );
    return found;
  }
}
