import { describe, expect, it } from 'vitest';
import { EMPTY_DECISIONS } from '../src/decisions';
import { loadWorkspace, saveWorkspace, type Workspace } from '../src/storage';

function memory(initial?: string) {
  let value = initial ?? null;
  return { getItem: () => value, setItem: (_: string, next: string) => void (value = next) };
}

const workspace: Workspace = {
  source: 'flowchart LR\n  a --> b\n',
  theme: 'blueprint',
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
      source: 'flowchart LR',
      theme: 'enterprise-dark',
      decisions: { ...EMPTY_DECISIONS, ignored: ['x|y'] },
    });
  });
});
