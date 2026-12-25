import { beforeEach, describe, expect, it } from 'vitest';
import { useEditor } from '../src/store';

const state = () => useEditor.getState();
const RULE = { template: '{env}-{label}', env: 'prod' };

describe('editor history', () => {
  beforeEach(() => useEditor.setState(useEditor.getInitialState(), true));

  it('undoes opening a document without losing anything typed before or after', () => {
    state().setSource('typed before');
    state().setNaming(RULE);
    state().openSource('Opened', 'opened');
    expect(state().decisions.naming).toBeUndefined();
    state().setSource('opened and edited');

    state().undo();
    expect(state().source).toBe('typed before');
    expect(state().title).toBe('Azure web application');
    expect(state().decisions.naming).toEqual(RULE);

    state().redo();
    expect(state().title).toBe('Opened');
    expect(state().source).toBe('opened and edited');
    expect(state().decisions.naming).toBeUndefined();
  });

  it('undoing a decision leaves later typing alone', () => {
    state().setNaming(RULE);
    state().setSource('typed after');
    state().undo();
    expect(state().decisions.naming).toBeUndefined();
    expect(state().source).toBe('typed after');
  });

  it('a new decision clears redo, and undo stops at the beginning', () => {
    state().setNaming(RULE);
    state().undo();
    state().setNaming({ template: '{label}' });
    expect(state().future).toEqual([]);
    state().undo();
    state().undo();
    expect(state().past).toEqual([]);
  });
});
