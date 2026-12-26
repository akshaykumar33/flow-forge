'use client';

import { MagnifyingGlass } from '@phosphor-icons/react';
import { shapePreview } from '@flowforge/renderer';
import { RadioGroup } from 'radix-ui';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { afterSelection, DRAG_TYPE, insert, setDragged, type Item } from '../editing';
import { loadCatalog, logoUrl, type CatalogEntry } from '../logos';
import { sanitizeSvg } from '../sanitize';
import { SHAPE_LIST } from '../shapes';
import { useEditor } from '../store';

const SETS = [
  ['shapes', 'Shapes'],
  ['aws', 'AWS'],
  ['azure', 'Azure'],
  ['gcp', 'Google'],
  ['brands', 'Brands'],
] as const;
type SetId = (typeof SETS)[number][0];

/** Tiles drawn at first. Hundreds of images at once make the panel stutter. */
const PAGE = 60;

const words = (text: string) => text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
/** Every typed word starts a word of the name, or the name without its spaces contains it all. */
function matches(name: string, query: string): boolean {
  const typed = words(query);
  const own = words(name);
  return (
    typed.every((t) => own.some((w) => w.startsWith(t))) || own.join('').includes(typed.join(''))
  );
}

function Tile({ item, name, children }: { item: Item; name: string; children: ReactNode }) {
  return (
    <button
      type="button"
      draggable
      title={name}
      onDragStart={(e) => {
        setDragged(item);
        e.dataTransfer.setData(DRAG_TYPE, name);
        e.dataTransfer.effectAllowed = 'copy';
      }}
      onDragEnd={() => setDragged(undefined)}
      onClick={() => void insert(item, afterSelection())}
      className="flex min-w-0 cursor-grab flex-col items-center gap-1.5 rounded-xl px-1 pb-2 pt-3 hover:bg-hover active:cursor-grabbing"
    >
      {children}
      <span className="w-full truncate text-center text-xs text-muted">{name}</span>
    </button>
  );
}

function Section({
  name,
  heading,
  count,
  children,
}: {
  name: string;
  heading: boolean;
  count: number;
  children: ReactNode;
}) {
  return count === 0 ? null : (
    <section aria-label={name} className="mb-5">
      {heading && <h3 className="mb-1 px-1 text-xs text-muted">{name}</h3>}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(84px,1fr))] gap-1">{children}</div>
    </section>
  );
}

/** Everything that can be put in a diagram: drag it onto the canvas, or click it. */
export function InsertPanel() {
  const [set, setSet] = useState<SetId>('shapes');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [catalog, setCatalog] = useState<CatalogEntry[] | 'failed'>();
  const after = useEditor((s) => s.model?.nodes.find((n) => n.id === s.selectedId));
  const searching = query.trim() !== '';

  const needed = searching || set !== 'shapes';
  useEffect(() => {
    if (!needed || Array.isArray(catalog)) return;
    loadCatalog().then(setCatalog, () => setCatalog('failed'));
  }, [needed, catalog]);

  const shapes = useMemo(
    () => SHAPE_LIST.filter(([id, name]) => matches(`${name} ${id}`, query)),
    [query],
  );
  const logos = useMemo(
    () =>
      Array.isArray(catalog)
        ? catalog.filter((c) =>
            searching ? matches(`${c.label} ${c.name}`, query) : c.set === set,
          )
        : [],
    [catalog, searching, query, set],
  );
  const showShapes = searching || set === 'shapes';
  const shown = logos.slice(0, limit);

  return (
    <div className="flex h-full flex-col">
      <div className="px-5 pb-3">
        <div className="relative">
          <MagnifyingGlass
            aria-hidden
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
          />
          <input
            type="search"
            aria-label="Search shapes and logos"
            placeholder="Search 1,700 shapes and logos"
            className="field pl-9"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(PAGE);
            }}
          />
        </div>
        {!searching && (
          <RadioGroup.Root
            aria-label="Collection"
            value={set}
            onValueChange={(id) => {
              setSet(id as SetId);
              setLimit(PAGE);
            }}
            className="mt-3 flex flex-wrap gap-1"
          >
            {SETS.map(([id, name]) => (
              <RadioGroup.Item
                key={id}
                value={id}
                className="h-7 rounded-full px-2.5 text-xs text-muted hover:text-ink data-[state=checked]:bg-hover data-[state=checked]:font-medium data-[state=checked]:text-ink"
              >
                {name}
              </RadioGroup.Item>
            ))}
          </RadioGroup.Root>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-4">
        {showShapes && (
          <Section name="Shapes" heading={searching} count={shapes.length}>
            {shapes.map(([shape, name]) => (
              <Tile key={shape} name={name} item={{ label: name.split(',')[0]!, shape }}>
                <span
                  aria-hidden
                  className="h-10 w-14 [&_svg]:h-full [&_svg]:w-full"
                  dangerouslySetInnerHTML={{ __html: sanitizeSvg(shapePreview(shape)) }}
                />
              </Tile>
            ))}
          </Section>
        )}
        {needed && (
          <Section
            name={searching ? 'Logos' : SETS.find(([id]) => id === set)![1]}
            heading={searching}
            count={shown.length}
          >
            {shown.map((logo) => (
              <Tile
                key={logo.file}
                name={logo.name}
                item={{ label: logo.label, shape: 'rectangle' }}
              >
                <span className="grid size-10 place-items-center rounded-lg bg-white p-1.5">
                  <img
                    src={logoUrl(logo.file)}
                    alt=""
                    loading="lazy"
                    draggable={false}
                    className="max-h-full max-w-full"
                  />
                </span>
              </Tile>
            ))}
          </Section>
        )}
        {needed && logos.length > limit && (
          <button
            type="button"
            className="button mb-5 w-full"
            onClick={() => setLimit(limit + 4 * PAGE)}
          >
            Show more ({logos.length - limit} left)
          </button>
        )}
        {needed && catalog === undefined && <p className="px-1 text-muted">Loading logos…</p>}
        {needed && catalog === 'failed' && (
          <p className="px-1 text-muted">
            The logos did not load. Check your connection, then search again.
          </p>
        )}
        {searching && Array.isArray(catalog) && shapes.length + logos.length === 0 && (
          <p className="px-1 text-muted">Nothing is called that. Try a shorter word.</p>
        )}
      </div>
      <p className="shrink-0 border-t border-line px-5 py-3 text-xs text-muted">
        {after
          ? `Click to add after ${after.label || after.id}, or drag onto the diagram.`
          : 'Drag onto the diagram, or click to add. FlowForge arranges it for you.'}
      </p>
    </div>
  );
}
