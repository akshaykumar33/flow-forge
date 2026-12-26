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
  it('starts a diagram from nothing', { timeout: 30_000 }, async () => {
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

  it('keeps what Mermaid has no syntax for in lines of its own, and takes them back', async () => {
    const start = 'flowchart LR\n  %% mine\n  a[Start here] --> b:::warm\n';
    const styled: Edit[] = [
      { type: 'set-node', id: 'a', shape: 'star' },
      { type: 'set-node', id: 'a', motion: 'pulse' },
      { type: 'set-node', id: 'b', icon: 'ph:bell-duotone' },
      { type: 'set-edge', id: 'L_a_b_0', motion: 'dots', bend: 'curved' },
    ];
    let source = start;
    for (const edit of styled) source = (await edited(edit, source)).source;
    expect(source).toBe(
      'flowchart LR\n  %% mine\n  a[Start here] e1@--> b:::warm\n' +
        '  class a shape-star\n  class a motion-pulse\n' +
        '  b@{ shape: rect, icon: "ph:bell-duotone", label: "b" }\n' +
        '  e1@{ curve: basis }\n  class e1 motion-dots\n',
    );
    const after = await model(source);
    expect(after.nodes).toMatchObject([
      { id: 'a', label: 'Start here', shape: 'star', motion: 'pulse' },
      { id: 'b', shape: 'rectangle', icon: 'ph:bell-duotone' },
    ]);
    expect(after.edges).toMatchObject([{ id: 'e1', bend: 'curved', motion: 'dots' }]);

    const cleared: Edit[] = [
      { type: 'set-edge', id: 'e1', motion: 'none', bend: 'auto' },
      { type: 'set-node', id: 'a', shape: 'rectangle', motion: 'none' },
      { type: 'set-node', id: 'b', icon: 'auto' },
    ];
    for (const edit of cleared) source = (await edited(edit, source)).source;
    expect(source).toBe('flowchart LR\n  %% mine\n  a[Start here] e1@--> b:::warm\n  b["b"]\n');
  });

  it('removes an animated connection without leaving its settings behind', async () => {
    const source = 'flowchart LR\n  a e1@--> b --> a\n  e1@{ animation: slow }\n';
    const out = await edited({ type: 'remove-edge', id: 'e1' }, source);
    expect(out).toMatchObject({ rewritten: false, source: 'flowchart LR\n  a\n  b --> a\n' });
  });

  it('adds a node on a line of a chosen kind', async () => {
    const { source } = await edited(
      {
        type: 'add-node',
        id: 'b',
        label: 'B',
        shape: 'gear',
        icon: 'ph:gear-duotone',
        from: 'a',
        line: { stroke: 'thick', arrowStart: 'arrow', motion: 'flow' },
      },
      'flowchart LR\n  a\n',
    );
    expect(source).toContain('a e1@<==> b@{ shape: rect, icon: "ph:gear-duotone", label: "B" }');
    expect((await model(source)).edges[0]).toMatchObject({ motion: 'flow', arrowStart: 'arrow' });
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
        { type: 'set-node', id, shape: 'star', motion: 'glow' },
        { type: 'set-node', id, icon: 'ph:bell-duotone' },
        { type: 'connect', source: id, target: 'user' },
      ]),
      ...edges.flatMap(({ id }): Edit[] => [
        { type: 'remove-edge', id },
        { type: 'set-edge', id, label: 'a "b" -->' },
        { type: 'set-edge', id, stroke: 'thick', arrowEnd: 'none' },
        { type: 'set-edge', id, motion: 'comet', bend: 'curved' },
      ]),
    ];
    for (const edit of edits) {
      const result = await edited(edit);
      expect(result.source, JSON.stringify(edit)).toContain('%% who calls what');
    }
  }, 30_000);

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

describe('placing by hand', () => {
  it('writes positions and sizes as classes, each on its own line, and takes them back', async () => {
    const place = (nodes: Extract<Edit, { type: 'place' }>['nodes'], source?: string) =>
      edited({ type: 'place', nodes }, source);
    const first = await place({
      user: { position: { x: 0, y: -40 } },
      kv: { position: { x: 300, y: 20 }, size: { width: 200, height: 90 } },
    });
    expect(first.rewritten).toBe(false);
    expect(changed(first.source)).toEqual({
      gone: [],
      new: ['  class user at-0-m40', '  class kv at-300-20', '  class kv size-200-90'],
    });
    expect(first.model.nodes.find((n) => n.id === 'user')?.position).toEqual({ x: 0, y: -40 });

    const moved = await place({ kv: { position: { x: 310, y: 20 } } }, first.source);
    expect(changed(moved.source, first.source)).toEqual({
      gone: ['  class kv at-300-20'],
      new: ['  class kv at-310-20'],
    });
    const back = await place(
      { user: { position: null }, kv: { position: null, size: null } },
      moved.source,
    );
    expect(back.source).toBe(SOURCE);
  });

  it('keeps a position when the node is renamed, and drops it with the node', async () => {
    const { source } = await edited({ type: 'place', nodes: { kv: { position: { x: 1, y: 2 } } } });
    const renamed = await edited({ type: 'set-node', id: 'kv', label: 'Vault' }, source);
    expect(renamed.model.nodes.find((n) => n.id === 'kv')?.position).toEqual({ x: 1, y: 2 });
    const removed = await edited({ type: 'remove-node', id: 'kv' }, source);
    expect(removed.source).not.toContain('kv');
  });

  it('adds copies with their connections, inside the group they came from', async () => {
    const { nodes, edges } = await model(SOURCE);
    const copy = (id: string) => ({ ...nodes.find((n) => n.id === id)!, id: `${id}_2` });
    const result = await edited({
      type: 'add',
      nodes: [copy('app'), { ...copy('user'), position: { x: 5, y: 5 } }],
      edges: [{ ...edges.find((e) => e.source === 'user')!, source: 'user_2', target: 'app_2' }],
    });
    expect(result.rewritten).toBe(false);
    expect(changed(result.source).gone).toEqual([]);
    expect(result.model.nodes.find((n) => n.id === 'app_2')?.groupId).toBe('vnet');
  });

  it('takes a node out of its group, and moves it to another, without writing the rest again', async () => {
    const source =
      'flowchart LR\n  %% mine\n  subgraph g\n    a[A]\n    b\n  end\n  subgraph h\n    c\n  end\n';
    const out = await edited({ type: 'move-node', id: 'a' }, source);
    expect(out.rewritten).toBe(false);
    expect(out.source).toContain('%% mine');
    expect(out.model.nodes.find((n) => n.id === 'a')?.groupId).toBeUndefined();
    const over = await edited({ type: 'move-node', id: 'a', groupId: 'h' }, source);
    expect(over.rewritten).toBe(false);
    expect(over.source).toContain('    c\n    a[A]\n');
  });

  it('makes several changes together, or none', async () => {
    const both = await editSource(
      'flowchart LR\n  a --> b\n',
      [
        { type: 'place', nodes: { a: { position: { x: 1, y: 1 } } } },
        { type: 'add-node', id: 'c', label: 'C', shape: 'star', position: { x: 9, y: 9 } },
      ],
      parse,
    );
    expect(both.ok && both.source).toBe(
      'flowchart LR\n  a --> b\n  class a at-1-1\n  c["C"]\n  class c shape-star\n  class c at-9-9\n',
    );
    const none = await editSource(
      'flowchart LR\n  a --> b\n',
      [
        { type: 'remove-node', id: 'a' },
        { type: 'remove-node', id: 'ghost' },
      ],
      parse,
    );
    expect(none.ok).toBe(false);
  });
});
