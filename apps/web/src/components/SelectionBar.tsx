'use client';

import {
  AlignBottom,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignLeft,
  AlignRight,
  AlignTop,
  ArrowsOutLineHorizontal,
  ArrowsOutLineVertical,
  Copy,
  Trash,
  type Icon,
} from '@phosphor-icons/react';
import { align, distribute, duplicate } from '../arrange';
import { removeSelection } from '../editing';
import type { Alignment } from '../placing';
import { useEditor } from '../store';
import { IconButton } from '../ui/IconButton';

export const ALIGNMENTS: readonly (readonly [Alignment, string, Icon])[] = [
  ['left', 'Align left', AlignLeft],
  ['centre', 'Align centres', AlignCenterHorizontal],
  ['right', 'Align right', AlignRight],
  ['top', 'Align top', AlignTop],
  ['middle', 'Align middles', AlignCenterVertical],
  ['bottom', 'Align bottom', AlignBottom],
];

/** For several selected nodes. One node has the inspector, one connection its own bar. */
export function SelectionBar() {
  const ids = useEditor((s) => s.selectedIds);
  if (ids.length < 2) return null;
  const few = ids.length < 3;
  return (
    <div
      role="group"
      aria-label="Selection"
      className="floating absolute bottom-[70px] left-1/2 z-10 flex w-max max-w-[calc(100%-24px)] -translate-x-1/2 flex-wrap items-center justify-center gap-0.5 rounded-xl p-1.5"
    >
      <span className="px-2.5 text-[13px] tabular-nums text-muted">{ids.length} selected</span>
      {ALIGNMENTS.map(([how, label, Glyph]) => (
        <IconButton key={how} side="top" label={label} onClick={() => void align(how)}>
          <Glyph aria-hidden weight="duotone" />
        </IconButton>
      ))}
      <IconButton
        side="top"
        label="Space out across"
        inactive={few}
        onClick={() => void distribute('x')}
      >
        <ArrowsOutLineHorizontal aria-hidden weight="duotone" />
      </IconButton>
      <IconButton
        side="top"
        label="Space out down"
        inactive={few}
        onClick={() => void distribute('y')}
      >
        <ArrowsOutLineVertical aria-hidden weight="duotone" />
      </IconButton>
      <span aria-hidden className="mx-1 hidden h-5 w-px bg-line sm:block" />
      <span className="flex gap-1.5">
        <button type="button" className="button" onClick={() => void duplicate(ids)}>
          <Copy aria-hidden weight="duotone" className="size-4" /> Duplicate
        </button>
        <button type="button" className="button" onClick={() => void removeSelection()}>
          <Trash aria-hidden weight="duotone" className="size-4" /> Delete
        </button>
      </span>
    </div>
  );
}
