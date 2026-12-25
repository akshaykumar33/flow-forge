/** `stepping` plays one stage and then pauses. */
export type PlaybackMode = 'paused' | 'playing' | 'stepping';

export interface PlaybackState {
  /** Index of the stage on screen, or -1 before the first one. */
  stage: number;
  /** How far through that stage, from 0 to 1. */
  progress: number;
  mode: PlaybackMode;
}

export const IDLE: PlaybackState = { stage: -1, progress: 0, mode: 'paused' };

const finished = (s: PlaybackState, stages: number) => s.stage >= stages - 1 && s.progress >= 1;

/** Starts or resumes. After the last stage it starts over. */
export function play(state: PlaybackState, stages: number): PlaybackState {
  if (stages === 0) return IDLE;
  if (state.stage < 0 || finished(state, stages)) return { stage: 0, progress: 0, mode: 'playing' };
  return { ...state, mode: 'playing' };
}

export function pause(state: PlaybackState): PlaybackState {
  return { ...state, mode: 'paused' };
}

/**
 * Plays the next stage. A stage paused part-way is finished first; one still moving is cut short,
 * so quick repeated presses each count.
 */
export function stepForward(state: PlaybackState, stages: number): PlaybackState {
  if (stages === 0) return IDLE;
  if (finished(state, stages)) return pause(state);
  const partWay = state.stage >= 0 && state.progress < 1;
  if (partWay && (state.mode === 'paused' || state.stage === stages - 1)) {
    return { ...state, mode: 'stepping' };
  }
  return { stage: state.stage + 1, progress: 0, mode: 'stepping' };
}

/** Shows one stage as completed, for a scrubber. Values out of range go to the nearest end. */
export function seek(stage: number, stages: number): PlaybackState {
  const target = Math.min(Math.trunc(stage), stages - 1);
  return target < 0 ? IDLE : { stage: target, progress: 1, mode: 'paused' };
}

/** Goes to the end of the previous stage; from the first stage, back to the beginning. */
export function stepBack(state: PlaybackState): PlaybackState {
  if (state.stage <= 0) return IDLE;
  return { stage: state.stage - 1, progress: 1, mode: 'paused' };
}

/**
 * Moves time on by `amount` stages. Never loops: playback pauses at the end of the last stage.
 * At most one stage boundary is crossed per call, so a slow frame cannot skip a stage unseen.
 */
export function advance(state: PlaybackState, amount: number, stages: number): PlaybackState {
  if (state.mode === 'paused' || state.stage < 0) return state;
  const progress = state.progress + Math.max(0, amount);
  if (progress < 1) return { ...state, progress };
  if (state.mode === 'playing' && state.stage < stages - 1) {
    return { ...state, stage: state.stage + 1, progress: 0 };
  }
  return { ...state, progress: 1, mode: 'paused' };
}
