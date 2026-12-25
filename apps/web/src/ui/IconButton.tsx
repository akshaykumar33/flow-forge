'use client';

import { Tooltip } from 'radix-ui';
import type { ComponentProps, ReactNode } from 'react';

interface Props extends Omit<ComponentProps<'button'>, 'children'> {
  label: string;
  shortcut?: string;
  side?: 'top' | 'bottom' | 'left' | 'right';
  /** Dims the button and ignores clicks, but keeps it focusable so focus is never dropped. */
  inactive?: boolean;
  children: ReactNode;
}

/** An icon with a name: read out by screen readers and shown as a tooltip. */
export function IconButton({ label, shortcut, side, inactive, onClick, children, ...rest }: Props) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <button
          type="button"
          aria-label={label}
          aria-disabled={inactive}
          onClick={(e) => !inactive && onClick?.(e)}
          {...rest}
          className={`icon-button ${rest.className ?? ''}`}
        >
          {children}
        </button>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content side={side ?? 'bottom'} sideOffset={8} className="tooltip">
          {label}
          {shortcut && <kbd className="ml-2 font-sans opacity-60">{shortcut}</kbd>}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
