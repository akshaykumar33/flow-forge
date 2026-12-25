import { serializeModel, type GraphModel } from '@flowforge/core';
import { describe, expect, it } from 'vitest';
import { openDocument } from '../src/document';

const SOURCE = 'flowchart LR\n  gw[API Gateway] --> fn[Orders]\n';

describe('openDocument', () => {
  it('opens Mermaid files, normalising line endings and a byte-order mark', () => {
    const result = openDocument('a.mmd', '\uFEFF' + SOURCE.replaceAll('\n', '\r\n'));
    expect(result).toEqual({ ok: true, source: SOURCE, accepted: {} });
  });

  it('opens the first Mermaid block of a Markdown file and says when there are more', () => {
    const block = '```mermaid\n' + SOURCE + '```\n';
    const one = openDocument('README.md', `# Title\n\n\`\`\`js\nx\n\`\`\`\n\n${block}`);
    expect(one).toEqual({ ok: true, source: SOURCE, accepted: {} });
    const two = openDocument('README.md', `${block}\n${block}`);
    expect(two).toMatchObject({ source: SOURCE, note: expect.stringContaining('first of 2') });
  });

  it('turns a JSON model into Mermaid, keeping only the services the user confirmed', () => {
    const choice = {
      key: 'service',
      value: 'aws.api-gateway',
      confidence: 0.8,
      provenance: 'user' as const,
      reason: 'test',
    };
    const model: GraphModel = {
      version: 1,
      diagramType: 'flowchart',
      direction: 'LR',
      nodes: [
        { id: 'gw', label: 'API Gateway', shape: 'rectangle', inferences: [choice] },
        {
          id: 'fn',
          label: 'Orders',
          shape: 'rectangle',
          inferences: [{ ...choice, provenance: 'heuristic' }],
        },
      ],
      edges: [],
      groups: [],
    };
    const result = openDocument('model.json', serializeModel(model));
    if (!result.ok) throw new Error(result.message);
    expect(result.accepted).toEqual({ gw: choice });
    expect(result.source).toContain('API Gateway');
    expect(result.source).toContain('Orders');
  });

  it.each([
    ['empty.mmd', '  \n', 'is empty'],
    ['notes.md', '# No diagram', 'no Mermaid code block'],
    ['broken.json', '{', 'not a FlowForge model'],
    ['other.json', '{"name":"x"}', 'not a FlowForge model'],
    ['huge.mmd', 'x'.repeat(1_000_001), 'too large'],
  ])('explains why %s cannot be opened', (name, text, reason) => {
    expect(openDocument(name, text)).toEqual({
      ok: false,
      message: expect.stringContaining(reason),
    });
  });
});
