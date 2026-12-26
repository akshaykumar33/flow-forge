'use client';

import {
  CONNECTORS,
  FILLS,
  FINISHES,
  themes,
  type Look,
  type Theme,
  type ThemeId,
} from '@flowforge/renderer';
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

const LOOKS = [
  {
    part: 'connectors',
    name: 'Lines',
    options: CONNECTORS,
    names: { sharp: 'Sharp', rounded: 'Rounded', curved: 'Curved' },
  },
  {
    part: 'fill',
    name: 'Colour',
    options: FILLS,
    names: { plain: 'Plain', tint: 'Soft', solid: 'Bold', outline: 'Outline' },
  },
  {
    part: 'finish',
    name: 'Finish',
    options: FINISHES,
    names: { flat: 'Flat', shadow: 'Shadow', sketch: 'Hand-drawn' },
  },
] as const satisfies readonly {
  part: keyof Look;
  name: string;
  options: readonly string[];
  names: Record<string, string>;
}[];

function LookPicker() {
  const look = useEditor((s) => s.look);
  const setLook = useEditor((s) => s.setLook);
  return (
    <div className="mt-4 grid gap-2 border-t border-line pt-4">
      {LOOKS.map(({ part, name, options, names }) => (
        <div key={part} className="flex items-center justify-between gap-4">
          <span id={`look-${part}`}>{name}</span>
          <RadioGroup.Root
            aria-labelledby={`look-${part}`}
            value={look[part]}
            onValueChange={(value) => setLook({ [part]: value })}
            className="flex rounded-[10px] bg-hover p-0.5"
          >
            {options.map((option) => (
              <RadioGroup.Item
                key={option}
                value={option}
                className="h-8 rounded-lg px-2.5 text-[13px] text-muted hover:text-ink data-[state=checked]:bg-raised data-[state=checked]:font-medium data-[state=checked]:text-ink data-[state=checked]:shadow-sm"
              >
                {(names as Record<string, string>)[option]}
              </RadioGroup.Item>
            ))}
          </RadioGroup.Root>
        </div>
      ))}
    </div>
  );
}

function Toggle({
  name,
  hint,
  checked,
  onChange,
}: {
  name: string;
  hint: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="mt-4 flex items-center justify-between gap-4 border-t border-line pt-4">
      <span>
        {name}
        <span className="block text-xs text-muted">{hint}</span>
      </span>
      <Switch.Root
        checked={checked}
        onCheckedChange={onChange}
        className="h-6 w-10 shrink-0 rounded-full bg-line p-0.5 transition-colors data-[state=checked]:bg-spot"
      >
        <Switch.Thumb className="block size-5 rounded-full bg-white shadow-sm transition-transform data-[state=checked]:translate-x-4" />
      </Switch.Root>
    </label>
  );
}

export function ThemePicker() {
  const { theme, setTheme, icons, setIcons, moving, setMoving } = useEditor();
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
          <LookPicker />
          <Toggle
            name="Moving connections"
            hint="Light runs along the arrows, unless your system asks for less motion"
            checked={moving}
            onChange={setMoving}
          />
          <Toggle
            name="Icons and logos"
            hint="Product logos, which belong to their owners, and drawings for the rest"
            checked={icons}
            onChange={setIcons}
          />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
