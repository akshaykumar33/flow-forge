'use client';

import {
  advance,
  IDLE,
  pause,
  play,
  seek,
  stepBack,
  stepForward,
  type PlaybackState,
} from '@flowforge/simulator';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

const STAGE_MS = 1100;
/** A background tab or a long task must not make the flow jump. */
const MAX_FRAME_MS = 64;

export interface Playback {
  state: PlaybackState;
  speed: number;
  setSpeed(speed: number): void;
  toggle(): void;
  forward(): void;
  back(): void;
  reset(): void;
  restart(): void;
  seekTo(stage: number): void;
}

/**
 * Runs playback on animation frames, only while something is moving. `onFrame` gets every frame;
 * React state changes only when the stage or mode does.
 */
export function usePlayback(stages: number, onFrame: (state: PlaybackState) => void): Playback {
  const [state, setState] = useState(IDLE);
  const [speed, setSpeed] = useState(1);
  const live = useRef(IDLE);
  const frameHandler = useRef(onFrame);
  useEffect(() => {
    frameHandler.current = onFrame;
  }, [onFrame]);

  const update = useCallback((next: PlaybackState) => {
    live.current = next;
    frameHandler.current(next);
    setState((shown) => (shown.stage === next.stage && shown.mode === next.mode ? shown : next));
  }, []);

  const running = state.mode !== 'paused';
  useEffect(() => {
    if (!running) return;
    let last: number | undefined;
    let frame = requestAnimationFrame(function tick(now) {
      const elapsed = Math.min(MAX_FRAME_MS, now - (last ?? now));
      last = now;
      update(advance(live.current, (elapsed * speed) / STAGE_MS, stages));
      if (live.current.mode !== 'paused') frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [running, speed, stages, update]);

  return {
    state,
    speed,
    setSpeed,
    toggle: () =>
      update(live.current.mode === 'playing' ? pause(live.current) : play(live.current, stages)),
    forward: () => update(stepForward(live.current, stages)),
    back: () => update(stepBack(live.current)),
    reset: useCallback(() => update(IDLE), [update]),
    restart: () => update(play(IDLE, stages)),
    seekTo: (stage) => update(seek(stage, stages)),
  };
}

/** Whether a media query matches, kept up to date. */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (changed) => {
      const media = window.matchMedia(query);
      media.addEventListener('change', changed);
      return () => media.removeEventListener('change', changed);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

export const useReducedMotion = () => useMedia('(prefers-reduced-motion: reduce)');
