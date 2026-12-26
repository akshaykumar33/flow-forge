import { CaretDown, Check } from '@phosphor-icons/react';
import { Select as Primitive } from 'radix-ui';

/** A dropdown in the interface's own colours. Browsers draw a native list themselves. */
export function Select({
  label,
  value,
  placeholder,
  options,
  onChange,
}: {
  label: string;
  /** Empty shows the placeholder. */
  value: string;
  placeholder?: string;
  options: readonly { value: string; name: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <Primitive.Root value={value} onValueChange={onChange}>
      <Primitive.Trigger
        aria-label={label}
        className="field flex items-center justify-between gap-2 text-left text-[13px] text-ink hover:bg-hover"
      >
        <span className="truncate">
          <Primitive.Value placeholder={placeholder} />
        </span>
        <Primitive.Icon>
          <CaretDown aria-hidden className="size-3 shrink-0 text-muted" />
        </Primitive.Icon>
      </Primitive.Trigger>
      <Primitive.Portal>
        <Primitive.Content
          position="popper"
          sideOffset={6}
          collisionPadding={12}
          className="floating popover max-h-[min(320px,var(--radix-select-content-available-height))] min-w-[var(--radix-select-trigger-width)] max-w-[min(320px,calc(100vw-24px))] overflow-hidden text-[13px]"
        >
          <Primitive.Viewport>
            {options.map((option) => (
              <Primitive.Item
                key={option.value}
                value={option.value}
                className="menu-item justify-between data-[state=checked]:font-medium"
              >
                <Primitive.ItemText>{option.name}</Primitive.ItemText>
                <Primitive.ItemIndicator>
                  <Check aria-hidden weight="bold" className="size-3.5 text-accent" />
                </Primitive.ItemIndicator>
              </Primitive.Item>
            ))}
          </Primitive.Viewport>
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  );
}
