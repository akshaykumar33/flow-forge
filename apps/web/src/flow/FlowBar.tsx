'use client';

import type { GraphModel } from '@flowforge/core';
import type { FlowPlan } from '@flowforge/simulator';
import { Pause, Play, RotateCcw, StepBack, StepForward } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Playback } from './usePlayback';

const SPEEDS = [0.5, 1, 2];

interface Props {
  model: GraphModel;
  plan: FlowPlan;
  playback: Playback;
  /** Set when playback follows only what is downstream of one node. */
  fromId: string | undefined;
  selectedId: string | undefined;
  onFrom(id: string | undefined): void;
}

function IconButton(props: {
  label: string;
  disabled: boolean;
  onClick(): void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={props.label}
      title={props.label}
      // Kept focusable while unavailable, so stepping to the end does not drop keyboard focus.
      aria-disabled={props.disabled}
      onClick={() => !props.disabled && props.onClick()}
      className="grid size-8 place-items-center rounded hover:bg-line/50 aria-disabled:opacity-40"
    >
      {props.children}
    </button>
  );
}

export function FlowBar({ model, plan, playback, fromId, selectedId, onFrom }: Props) {
  const { state, speed } = playback;
  const total = plan.stages.length;
  const label = (id: string) =>
    model.nodes.find((n) => n.id === id)?.label ??
    model.groups.find((g) => g.id === id)?.label ??
    id;

  const hops = plan.stages[state.stage]?.hops ?? [];
  const more = hops.length > 1 ? ` and ${hops.length - 1} more` : '';
  const status =
    total === 0
      ? fromId
        ? 'Nothing flows out of this node'
        : 'No connections to follow'
      : state.stage < 0
        ? `${total} ${total === 1 ? 'stage' : 'stages'}`
        : `Stage ${state.stage + 1} of ${total}`;
  const playing = state.mode === 'playing';
  const candidate = fromId ?? selectedId;

  return (
    <div
      role="group"
      aria-label="Flow playback"
      title="Shows the order of connections. It is not a simulation of real timing."
      className="absolute bottom-3 left-3 flex h-10 max-w-[calc(100%-190px)] items-center gap-0.5 rounded-md border border-line bg-panel px-1 text-xs"
    >
      <IconButton
        label={playing ? 'Pause flow' : 'Play flow'}
        disabled={total === 0}
        onClick={playback.toggle}
      >
        {playing ? (
          <Pause aria-hidden className="size-4 fill-current" />
        ) : (
          <Play aria-hidden className="size-4 fill-accent text-accent" />
        )}
      </IconButton>
      <IconButton label="Previous stage" disabled={state.stage < 0} onClick={playback.back}>
        <StepBack aria-hidden className="size-4" />
      </IconButton>
      <IconButton
        label="Next stage"
        disabled={total === 0 || (state.stage === total - 1 && state.mode === 'paused')}
        onClick={playback.forward}
      >
        <StepForward aria-hidden className="size-4" />
      </IconButton>
      <IconButton label="Reset flow" disabled={state.stage < 0} onClick={playback.reset}>
        <RotateCcw aria-hidden className="size-3.5" />
      </IconButton>

      {/* Announced when stepping by hand; silent while playing, where it would never stop. */}
      <p
        aria-live={playing ? 'off' : 'polite'}
        className="flex min-w-0 items-baseline gap-2 border-l border-line pl-2.5 pr-1"
      >
        <span className="shrink-0 font-mono">{status}</span>
        {hops[0] && (
          <span className="truncate text-muted">
            {label(hops[0].from)} → {label(hops[0].to)}
            {more}
          </span>
        )}
      </p>

      {candidate && (
        <button
          type="button"
          aria-pressed={fromId !== undefined}
          onClick={() => onFrom(fromId ? undefined : candidate)}
          className="h-7 max-w-44 shrink-0 truncate rounded border border-line px-2 hover:border-muted aria-pressed:border-accent aria-pressed:text-accent"
        >
          From {label(candidate)}
        </button>
      )}
      <select
        aria-label="Playback speed"
        value={speed}
        onChange={(e) => playback.setSpeed(Number(e.target.value))}
        className="ml-1 h-7 shrink-0 rounded border border-line bg-panel px-1 hover:border-muted"
      >
        {SPEEDS.map((s) => (
          <option key={s} value={s}>
            {s}×
          </option>
        ))}
      </select>
    </div>
  );
}
