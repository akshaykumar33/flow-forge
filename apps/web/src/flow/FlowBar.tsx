'use client';

import type { GraphModel } from '@flowforge/core';
import type { FlowPlan } from '@flowforge/simulator';
import {
  ArrowCounterClockwise,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  X,
} from '@phosphor-icons/react';
import { Slider } from 'radix-ui';
import { IconButton } from '../ui/IconButton';
import type { Playback } from './usePlayback';

const SPEEDS = [0.5, 1, 2];

interface Props {
  model: GraphModel;
  plan: FlowPlan;
  playback: Playback;
  /** Set when playback follows only what is downstream of one node. */
  fromId: string | undefined;
  onClearFrom(): void;
}

export function FlowBar({ model, plan, playback, fromId, onClearFrom }: Props) {
  const { state, speed } = playback;
  const total = plan.stages.length;
  const playing = state.mode === 'playing';
  const label = (id: string) =>
    model.nodes.find((n) => n.id === id)?.label ||
    model.groups.find((g) => g.id === id)?.label ||
    id;

  const hops = plan.stages[state.stage]?.hops ?? [];
  const more = hops.length > 1 ? ` and ${hops.length - 1} more` : '';
  const caption =
    total === 0
      ? fromId
        ? 'Nothing flows out of this node'
        : 'No connections to follow'
      : hops[0]
        ? `${label(hops[0].from)} → ${label(hops[0].to)}${more}`
        : '';

  return (
    <div
      role="group"
      aria-label="Flow playback"
      className="pointer-events-none absolute inset-x-3 bottom-4 flex flex-col items-center gap-3"
    >
      {/* Announced when stepping by hand; silent while playing, where it would never stop. */}
      <p
        aria-live={playing ? 'off' : 'polite'}
        className="max-w-full truncate rounded-full bg-page/85 px-3 font-serif text-[22px] tracking-[-0.015em] empty:hidden"
      >
        {caption}
      </p>
      <div className="floating pointer-events-auto flex h-12 max-w-full items-center gap-0.5 rounded-full px-2">
        <IconButton
          side="top"
          label="Previous stage"
          className="hidden rounded-full sm:grid"
          inactive={state.stage < 0}
          onClick={playback.back}
        >
          <SkipBack aria-hidden weight="fill" />
        </IconButton>
        <button
          type="button"
          aria-label={playing ? 'Pause flow' : 'Play flow'}
          aria-disabled={total === 0}
          onClick={() => total > 0 && playback.toggle()}
          className="mx-1 grid size-9 shrink-0 place-items-center rounded-full bg-spot text-on-spot transition-transform duration-100 active:scale-95 aria-disabled:opacity-30"
        >
          {playing ? (
            <Pause aria-hidden weight="fill" className="size-4" />
          ) : (
            <Play aria-hidden weight="fill" className="ml-0.5 size-4" />
          )}
        </button>
        <IconButton
          side="top"
          label="Next stage"
          className="hidden rounded-full sm:grid"
          inactive={total === 0 || (state.stage === total - 1 && state.mode === 'paused')}
          onClick={playback.forward}
        >
          <SkipForward aria-hidden weight="fill" />
        </IconButton>

        <Slider.Root
          min={0}
          max={Math.max(1, total)}
          value={[state.stage + 1]}
          disabled={total === 0}
          onValueChange={([value]) => playback.seekTo((value ?? 0) - 1)}
          className="relative mx-3 flex h-8 w-28 touch-none items-center sm:w-40"
        >
          <Slider.Track className="relative h-1 w-full overflow-hidden rounded-full bg-line">
            <Slider.Range className="absolute h-full rounded-full bg-spot" />
          </Slider.Track>
          <Slider.Thumb
            aria-label="Stage"
            aria-valuetext={state.stage < 0 ? 'Start' : `Stage ${state.stage + 1} of ${total}`}
            className="block size-3.5 rounded-full bg-spot ring-[3px] ring-raised"
          />
        </Slider.Root>
        <span className="min-w-9 text-center text-xs tabular-nums text-muted">
          {state.stage + 1} / {total}
        </span>

        <button
          type="button"
          aria-label={`Playback speed ${speed}×`}
          onClick={() => playback.setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]!)}
          className="h-8 min-w-10 rounded-full px-2 text-xs font-medium tabular-nums hover:bg-hover"
        >
          {speed}×
        </button>
        <IconButton
          side="top"
          label="Reset flow"
          className="rounded-full"
          inactive={state.stage < 0}
          onClick={playback.reset}
        >
          <ArrowCounterClockwise aria-hidden />
        </IconButton>
        {fromId && (
          <button
            type="button"
            aria-label={`Playing from ${label(fromId)}. Play the whole flow instead`}
            onClick={onClearFrom}
            className="ml-1 mr-1 flex h-8 min-w-0 max-w-40 items-center gap-1.5 rounded-full bg-accent-soft px-3 text-xs font-medium text-accent"
          >
            <span className="truncate">From {label(fromId)}</span>
            <X aria-hidden className="size-3 shrink-0" />
          </button>
        )}
      </div>
    </div>
  );
}
