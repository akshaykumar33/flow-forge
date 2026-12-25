/** Kinds of thing a node can be, coloured alike. Fewer than the categories, so colours stay distinct. */
export type Tone = 'compute' | 'data' | 'messaging' | 'network' | 'security' | 'people';

/** Service categories, as recorded by `@flowforge/providers`, and the kind each belongs to. */
const TONES: Readonly<Record<string, Tone>> = {
  compute: 'compute',
  containers: 'compute',
  serverless: 'compute',
  api: 'compute',
  database: 'data',
  storage: 'data',
  cache: 'data',
  analytics: 'data',
  messaging: 'messaging',
  integration: 'messaging',
  networking: 'network',
  identity: 'security',
  security: 'security',
  monitoring: 'security',
  actor: 'people',
  external: 'people',
};

export const toneOf = (category: string | undefined): Tone | undefined =>
  category !== undefined && Object.hasOwn(TONES, category) ? TONES[category] : undefined;
