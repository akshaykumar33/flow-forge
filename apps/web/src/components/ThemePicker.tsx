'use client';

import { themes, type Theme, type ThemeId } from '@flowforge/renderer';
import { Palette } from '@phosphor-icons/react';
import { Popover, RadioGroup, Switch } from 'radix-ui';
import { useEditor } from '../store';
import { THEME_ORDER } from '../ui/appearance';
import { IconButton } from '../ui/IconButton';

/** A miniature diagram in the theme's own colours: more honest than a name or a dot. */
function Swatch({ theme }: { theme: Theme }) {
  const node = {
    width: 26,
    height: 15,
    rx: 3,
    fill: theme.nodeFill,
    stroke: theme.nodeStroke,
  };
  return (
    <svg aria-hidden viewBox="0 0 120 64" className="block w-full rounded-[9px]">
      <rect width="120" height="64" fill={theme.background} />
      <rect
        x="54"
        y="8"
        width="58"
        height="48"
        rx="5"
        fill={theme.groupFill}
        stroke={theme.groupStroke}
      />
      <path d="M36 32H70M36 32H52V44H70" fill="none" stroke={theme.edge} />
      <path d="M36 32H52V20H70" fill="none" stroke={theme.accent} strokeWidth="1.75" />
      <rect x="10" y="24.5" {...node} stroke={theme.accent} strokeWidth="1.75" />
      <rect x="70" y="12.5" {...node} stroke={theme.tones?.data ?? theme.nodeStroke} />
      <rect x="70" y="36.5" {...node} stroke={theme.tones?.messaging ?? theme.nodeStroke} />
    </svg>
  );
}

export function ThemePicker() {
  const { theme, setTheme, icons, setIcons } = useEditor();
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <IconButton label="Theme">
          <Palette aria-hidden weight="duotone" />
        </IconButton>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          className="floating popover max-h-[80dvh] w-[min(440px,calc(100vw-24px))] overflow-auto p-4"
        >
          <RadioGroup.Root
            aria-label="Theme"
            value={theme}
            onValueChange={(id) => setTheme(id as ThemeId)}
            className="grid grid-cols-2 gap-3 sm:grid-cols-3"
          >
            {THEME_ORDER.map((id) => (
              <RadioGroup.Item
                key={id}
                value={id}
                className="group rounded-xl text-left text-xs text-muted data-[state=checked]:text-ink"
              >
                <span className="mb-1.5 block rounded-[10px] ring-1 ring-line group-hover:ring-muted group-data-[state=checked]:ring-2 group-data-[state=checked]:ring-accent">
                  <Swatch theme={themes[id]} />
                </span>
                <span className="px-0.5 group-data-[state=checked]:font-medium">
                  {themes[id].name}
                </span>
              </RadioGroup.Item>
            ))}
          </RadioGroup.Root>
          <label className="mt-4 flex items-center justify-between gap-4 border-t border-line pt-4">
            <span>
              Icons and logos
              <span className="block text-xs text-muted">
                Product logos, which belong to their owners, and drawings for the rest
              </span>
            </span>
            <Switch.Root
              checked={icons}
              onCheckedChange={setIcons}
              className="h-6 w-10 shrink-0 rounded-full bg-line p-0.5 transition-colors data-[state=checked]:bg-spot"
            >
              <Switch.Thumb className="block size-5 rounded-full bg-white shadow-sm transition-transform data-[state=checked]:translate-x-4" />
            </Switch.Root>
          </label>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
