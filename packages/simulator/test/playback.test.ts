import { describe, expect, it } from 'vitest';
import { advance, IDLE, pause, play, seek, stepBack, stepForward } from '../src/index.js';

describe('playback', () => {
  it('plays each stage in turn and stops at the end without looping', () => {
    let state = play(IDLE, 3);
    const seen = [state.stage];
    for (let i = 0; i < 50; i++) {
      state = advance(state, 0.4, 3);
      if (state.stage !== seen.at(-1)) seen.push(state.stage);
    }
    expect(seen).toEqual([0, 1, 2]);
    expect(state).toEqual({ stage: 2, progress: 1, mode: 'paused' });
    expect(play(state, 3)).toEqual({ stage: 0, progress: 0, mode: 'playing' });
  });

  it('pauses and resumes in place', () => {
    const half = advance(play(IDLE, 2), 0.5, 2);
    expect(advance(pause(half), 0.3, 2)).toEqual({ ...half, mode: 'paused' });
    expect(play(pause(half), 2)).toEqual(half);
  });

  it('steps forward one stage at a time and finishes a part-played one first', () => {
    let state = advance(stepForward(IDLE, 2), 5, 2);
    expect(state).toEqual({ stage: 0, progress: 1, mode: 'paused' });
    state = stepForward(pause(advance(stepForward(state, 2), 0.5, 2)), 2);
    expect(state).toEqual({ stage: 1, progress: 0.5, mode: 'stepping' });
    state = advance(state, 1, 2);
    expect(stepForward(state, 2)).toEqual(state);
  });

  it('counts every quick press, even while a stage is still moving', () => {
    let state = advance(stepForward(IDLE, 3), 0.9, 3);
    state = stepForward(state, 3);
    expect(state).toEqual({ stage: 1, progress: 0, mode: 'stepping' });
    state = advance(stepForward(state, 3), 0.5, 3);
    expect(stepForward(state, 3)).toEqual({ stage: 2, progress: 0.5, mode: 'stepping' });
  });

  it('steps back to the beginning', () => {
    const second = { stage: 1, progress: 0.5, mode: 'playing' as const };
    const first = stepBack(second);
    expect(first).toEqual({ stage: 0, progress: 1, mode: 'paused' });
    expect(stepBack(first)).toEqual(IDLE);
    expect(stepBack(IDLE)).toEqual(IDLE);
  });

  it('seeks to a completed stage, within range', () => {
    expect(seek(1, 3)).toEqual({ stage: 1, progress: 1, mode: 'paused' });
    expect(seek(9, 3).stage).toBe(2);
    expect(seek(-1, 3)).toEqual(IDLE);
    expect(seek(0, 0)).toEqual(IDLE);
  });

  it('never skips a stage on a slow frame, and an empty plan stays idle', () => {
    expect(advance(play(IDLE, 5), 99, 5).stage).toBe(1);
    expect(play(IDLE, 0)).toEqual(IDLE);
    expect(stepForward(IDLE, 0)).toEqual(IDLE);
  });
});
