import { describe, expect, it } from 'vitest';
import { EMPTY_DECISIONS } from '../src/decisions';
import { EDITOR_LOOK, loadWorkspace, saveWorkspace, type Workspace } from '../src/storage';

const KEY = 'flowforge:workspace:v3';

function memory(initial?: string) {
  const values = new Map(initial === undefined ? [] : [[KEY, initial]]);
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  };
}

const workspace: Workspace = {
  title: 'Orders',
  source: 'flowchart LR\n  a --> b\n',
  theme: 'blueprint',
  icons: false,
  look: { connectors: 'curved', fill: 'solid', finish: 'sketch' },
  moving: true,
  decisions: {
    accepted: {
      a: {
        key: 'service',
        value: 'aws.sqs',
        confidence: 0.8,
        provenance: 'user',
        reason: 'test',
      },
    },
    ignored: ['b|aws.sns'],
    naming: { template: '{env}-{label}', case: 'kebab', env: 'prod', groupIds: ['g'] },
  },
};

describe('workspace storage', () => {
  it('restores exactly what was saved', () => {
    const store = memory();
    expect(saveWorkspace(store, workspace)).toBe(true);
    expect(loadWorkspace(store)).toEqual(workspace);
  });

  it('reports a refused write instead of throwing', () => {
    const full = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    expect(saveWorkspace(full, workspace)).toBe(false);
  });

  it.each([undefined, 'not json', '[]', '{"source":1}'])('ignores unusable data: %s', (raw) => {
    expect(loadWorkspace(memory(raw))).toBeUndefined();
  });

  it('keeps the source when other parts are damaged', () => {
    const raw = JSON.stringify({
      source: 'flowchart LR',
      theme: 'constructor',
      decisions: { accepted: { a: { key: '' } }, ignored: [1, 'x|y'], naming: { template: 3 } },
    });
    expect(loadWorkspace(memory(raw))).toEqual({
      title: 'Untitled',
      source: 'flowchart LR',
      icons: true,
      look: EDITOR_LOOK,
      moving: false,
      decisions: { ...EMPTY_DECISIONS, ignored: ['x|y'] },
    });
  });

  it('keeps the work, but not the theme, saved before the redesign', () => {
    const old = JSON.stringify({ ...workspace, title: undefined, theme: 'enterprise-dark' });
    const store = { getItem: (key: string) => (key.endsWith(':v1') ? old : null) };
    expect(loadWorkspace({ ...store, setItem: () => {} })).toEqual({
      title: 'Untitled',
      source: workspace.source,
      icons: false,
      look: workspace.look,
      moving: true,
      decisions: workspace.decisions,
    });
  });
});

it('replaces a look it does not know, part by part', () => {
  const saved = { source: 'x', look: { connectors: 'curved', fill: 'neon' }, moving: 'yes' };
  const loaded = loadWorkspace(memory(JSON.stringify(saved)));
  expect(loaded?.look).toEqual({ connectors: 'curved', fill: 'plain', finish: 'flat' });
  expect(loaded?.moving).toBe(false);
});
