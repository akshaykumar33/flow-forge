import type { GraphModel } from '@flowforge/core';
import { describe, expect, it } from 'vitest';
import { editSource, parse, type Edit } from '../src/node.js';

const SOURCE = `%% who calls what
flowchart LR
  user((User)) -->|HTTPS| fd[Azure Front Door]
  subgraph azure[Azure Subscription]
    subgraph vnet[Virtual Network]
      app[App Service] --> fn(Function App)
    end
    fn -.->|events| sb[[Service Bus]]
    app --> sql[(Azure SQL Database)]
    app --> kv
  end
  fd --> app --> user
  style kv fill:#fff
  report@{ shape: doc, label: "A [b] --> c" }
  e1@{ shape: cloud }
  sb ==> report
`;

async function model(source: string): Promise<GraphModel> {
  const result = await parse(source);
  if (!result.ok) throw new Error(result.diagnostics[0]?.message);
  return result.model;
}
async function edited(edit: Edit, source = SOURCE) {
  const result = await editSource(source, edit, parse);
  if (!result.ok) throw new Error(result.diagnostics[0]?.message);
  return result;
}
/** Lines that are not in both texts. */
function changed(after: string, before = SOURCE) {
  const [a, b] = [before.split('\n'), after.split('\n')];
  return { gone: a.filter((l) => !b.includes(l)), new: b.filter((l) => !a.includes(l)) };
}

describe('editSource', () => {
  it('starts a diagram from nothing', async () => {
    const { source } = await edited(
      { type: 'add-node', id: 'a', label: 'A', shape: 'diamond' },
      '',
    );
    expect(source).toBe('flowchart LR\n  a{"A"}\n');
  });

  it('adds a node to a group, with an arrow, and leaves the rest alone', async () => {
    const { source, rewritten } = await edited({
      type: 'add-node',
      id: 'redis',
      label: 'Cache "hot"',
      shape: 'cylinder',
      groupId: 'vnet',
      from: 'app',
    });
    expect(rewritten).toBe(false);
    expect(changed(source)).toEqual({
      gone: [],
      new: ['      redis[("Cache #34;hot#34;")]', '  app --> redis'],
    });
    expect((await model(source)).nodes.find((n) => n.id === 'redis')?.groupId).toBe('vnet');
  });

  it('renames where the name is written', async () => {
    const { source } = await edited({ type: 'set-node', id: 'fn', label: 'Worker' });
    expect(changed(source).new).toEqual(['      app[App Service] --> fn("Worker")']);
    const named = await edited({ type: 'set-node', id: 'kv', label: 'Key Vault' });
    expect(changed(named.source).new).toEqual(['    app --> kv["Key Vault"]']);
  });

  it('changes a shape between both ways of writing one', async () => {
    const cloud = await edited({ type: 'set-node', id: 'sb', shape: 'cloud' });
    expect(cloud.source).toContain('sb@{ shape: cloud, label: "Service Bus" }');
    const box = await edited({ type: 'set-node', id: 'report', shape: 'rectangle' });
    expect(box.source).toContain('  report["A [b] --#62; c"]');
    expect([cloud.rewritten, box.rewritten]).toEqual([false, false]);
  });

  it('labels and restyles one connection of a chain', async () => {
    const { edges } = await model(SOURCE);
    const id = edges.find((e) => e.source === 'app' && e.target === 'user')!.id;
    const { source } = await edited({ type: 'set-edge', id, label: 'reply', stroke: 'dotted' });
    expect(changed(source).new).toEqual(['  fd --> app -.->|"reply"| user']);
  });

  it('removes a node with everything said about it, and nothing else', async () => {
    const { source, rewritten } = await edited({ type: 'remove-node', id: 'kv' });
    expect(rewritten).toBe(false);
    expect(changed(source)).toEqual({ gone: ['    app --> kv', '  style kv fill:#fff'], new: [] });
  });

  it('drops a group with its last node', async () => {
    const source = 'flowchart LR\n  a --> b\n  subgraph g\n    c\n  end\n';
    const after = await model((await edited({ type: 'remove-node', id: 'c' }, source)).source);
    expect(after.groups).toEqual([]);
    expect(after.nodes.map((n) => n.id)).toEqual(['a', 'b']);
  });

  it('makes every removal and change there is without losing a comment', async () => {
    const { nodes, edges } = await model(SOURCE);
    const edits: Edit[] = [
      ...nodes.flatMap(({ id }): Edit[] => [
        { type: 'remove-node', id },
        { type: 'set-node', id, label: 'New <b>name</b> | #1' },
        { type: 'set-node', id, shape: 'hexagon' },
        { type: 'connect', source: id, target: 'user' },
      ]),
      ...edges.flatMap(({ id }): Edit[] => [
        { type: 'remove-edge', id },
        { type: 'set-edge', id, label: 'a "b" -->' },
        { type: 'set-edge', id, stroke: 'thick', arrowEnd: 'none' },
      ]),
    ];
    for (const edit of edits) {
      const result = await edited(edit);
      expect(result.source, JSON.stringify(edit)).toContain('%% who calls what');
    }
  });

  it('writes the whole diagram again when no small change can do it, and says so', async () => {
    const out = await edited({ type: 'move-node', id: 'sql' });
    expect(out.rewritten).toBe(true);
    expect((await model(out.source)).nodes.find((n) => n.id === 'sql')?.groupId).toBeUndefined();
    const shared = 'flowchart LR\n  a & b --> c & d\n';
    const { edges } = await model(shared);
    const cut = await edited({ type: 'remove-edge', id: edges[0]!.id }, shared);
    expect(cut.rewritten).toBe(true);
    expect((await model(cut.source)).edges).toHaveLength(3);
  });

  it('refuses what cannot be, and text that is already broken', async () => {
    const add = { type: 'add-node', label: 'X', shape: 'rectangle' } as const;
    for (const [edit, source] of [
      [{ ...add, id: 'app' }, SOURCE],
      [{ ...add, id: 'end' }, SOURCE],
      [{ ...add, id: 'x', groupId: 'nowhere' }, SOURCE],
      [{ type: 'connect', source: 'app', target: 'nobody' }, SOURCE],
      [{ type: 'remove-edge', id: 'none' }, SOURCE],
      [{ ...add, id: 'x' }, 'flowchart LR\n  a --> ['],
    ] as [Edit, string][]) {
      const result = await editSource(source, edit, parse);
      expect(result.ok, JSON.stringify(edit)).toBe(false);
    }
  });
});
