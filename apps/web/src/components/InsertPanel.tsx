'use client';

import { LINE_MOTIONS, NODE_MOTIONS, takesIcon } from '@flowforge/core';
import { linePreview, nodeMotionPreview, shapePreview } from '@flowforge/renderer';
import { MagnifyingGlass, Prohibit } from '@phosphor-icons/react';
import { RadioGroup } from 'radix-ui';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { DRAG_TYPE, placeOnSelection, setDragged, setIcon, type LibraryItem } from '../editing';
import { CHARTS } from '../charts';
import { iconOf, loadCatalog, logoUrl } from '../logos';
import { sanitizeSvg } from '../sanitize';
import {
  LINE_MOTION_NAMES,
  LINES,
  NODE_MOTION_NAMES,
  SHAPE_SECTIONS,
  SHAPES,
  type LineKind,
} from '../shapes';
import { useEditor } from '../store';
import { Glyph, MaskIcon } from '../ui/Glyph';

const SETS = [
  ['shapes', 'Shapes'],
  ['charts', 'Charts'],
  ['lines', 'Lines'],
  ['motion', 'Motion'],
  ['icons', 'Icons'],
  ['aws', 'AWS'],
  ['azure', 'Azure'],
  ['gcp', 'Google'],
  ['brands', 'Brands'],
] as const;
type SetId = (typeof SETS)[number][0];

/** Search results drawn per kind at first, so that one large collection cannot hide the rest. */
const PER_KIND = 12;
/** The panel closes with its tab. It opens again where it was. */
let lastSet: SetId = 'shapes';

/** Tiles drawn at first. Hundreds of images at once make the panel stutter. */
const PAGE = 60;

interface Entry {
  key: string;
  set: SetId;
  /** The heading it is under in its collection. */
  section?: string;
  name: string;
  /** Other words that find it. */
  words: string;
  item: LibraryItem;
  /** Its picture alone, for a node that is already there. */
  icon?: string;
  picture: () => ReactNode;
}

const wordsOf = (text: string) => text.toLowerCase().match(/[a-z0-9]+/g) ?? [];

/**
 * How well an entry fits what was typed, lower being better: its name, words in its name, then
 * words about it. Undefined when it does not fit.
 */
function rank(entry: Entry, typed: string[]): number | undefined {
  const name = wordsOf(entry.name);
  const starts = (words: string[]) => typed.every((t) => words.some((w) => w.startsWith(t)));
  const whole = typed.join('');
  if (name.join('') === whole) return 0;
  if (starts(name)) return name[0]!.startsWith(typed[0]!) ? 1 : 2;
  if (name.join('').includes(whole)) return 3;
  return starts([...name, ...wordsOf(entry.words)]) ? 4 : undefined;
}

function Drawing({ svg }: { svg: string }) {
  const html = useMemo(() => ({ __html: sanitizeSvg(svg) }), [svg]);
  return (
    <span
      aria-hidden
      className="h-10 w-14 [&_svg]:h-full [&_svg]:w-full"
      // Drawn by the renderer from fixed names, and sanitised again.
      dangerouslySetInnerHTML={html}
    />
  );
}

const still = () => (
  <span className="grid h-10 place-items-center">
    <Prohibit aria-hidden className="size-5 text-muted" />
  </span>
);
const lineSection = ({ stroke, bend }: LineKind) =>
  bend
    ? 'Corners'
    : { solid: 'Solid', dotted: 'Dashed', thick: 'Thick', invisible: 'Hidden' }[stroke];
const ONE_WAY = { stroke: 'solid', arrowStart: 'none', arrowEnd: 'arrow' } as const;

/** What FlowForge draws itself. Logos and icons are lists that load when first needed. */
const DRAWN: Entry[] = [
  ...CHARTS.map((c): Entry => ({
    key: `chart ${c.id}`,
    set: 'charts',
    name: c.name,
    words: `${c.id} chart diagram`,
    item: { type: 'chart', name: c.name, source: c.source },
    picture: () => (
      <span className="grid h-10 place-items-center">
        <Glyph name={c.glyph} className="!size-7" />
      </span>
    ),
  })),
  ...SHAPE_SECTIONS.flatMap(([section, shapes]) =>
    shapes.map((shape): Entry => ({
      key: `shape ${shape}`,
      set: 'shapes',
      section,
      name: SHAPES[shape],
      words: `${shape} shape ${section}`,
      item: { type: 'node', label: SHAPES[shape].split(',')[0]!, shape },
      picture: () =>
        // Text has no outline to show.
        shape === 'text' ? (
          <span className="grid h-10 place-items-center font-serif text-[22px]">Aa</span>
        ) : (
          <Drawing svg={shapePreview(shape)} />
        ),
    })),
  ),
  ...LINES.map(({ id, name, words, ...line }): Entry => ({
    key: `line ${id}`,
    set: 'lines',
    section: lineSection({ id, name, words, ...line }),
    name,
    words,
    // A corner style keeps the rest of the line as it is.
    item: { type: 'line', line: line.bend ? { bend: line.bend } : line },
    picture: () => <Drawing svg={linePreview(line, id)} />,
  })),
  ...LINE_MOTIONS.map((motion): Entry => ({
    key: `line-motion ${motion}`,
    set: 'motion',
    section: 'For lines',
    name: LINE_MOTION_NAMES[motion],
    words: 'animation animated moving motion line connection',
    item: { type: 'line-motion', motion },
    picture: () => <Drawing svg={linePreview({ ...ONE_WAY, motion }, `motion-${motion}`)} />,
  })),
  {
    key: 'line-motion none',
    set: 'motion',
    section: 'For lines',
    name: 'Still line',
    words: 'stop no animation motion connection',
    item: { type: 'line-motion', motion: 'none' },
    picture: still,
  },
  ...NODE_MOTIONS.map((motion): Entry => ({
    key: `node-motion ${motion}`,
    set: 'motion',
    section: 'For boxes',
    name: NODE_MOTION_NAMES[motion],
    words: 'animation animated moving motion node box effect',
    item: { type: 'node-motion', motion },
    picture: () => <Drawing svg={nodeMotionPreview(motion)} />,
  })),
  {
    key: 'node-motion none',
    set: 'motion',
    section: 'For boxes',
    name: 'Still node',
    words: 'stop no animation motion box',
    item: { type: 'node-motion', motion: 'none' },
    picture: still,
  },
];

const title = (name: string) => {
  const words = name.replaceAll('-', ' ');
  return words[0]!.toUpperCase() + words.slice(1);
};

async function loadEntries(): Promise<Entry[]> {
  const { logos, icons } = await loadCatalog();
  return [
    ...icons.map(([id, words, section]): Entry => ({
      key: `icon ${id}`,
      set: 'icons',
      section,
      name: title(id),
      words,
      icon: `ph:${id}-duotone`,
      item: { type: 'node', label: title(id), shape: 'rectangle', icon: `ph:${id}-duotone` },
      picture: () => (
        <span className="grid h-10 place-items-center">
          <MaskIcon file={`ph/${id}.svg`} className="size-7" />
        </span>
      ),
    })),
    ...logos.map((logo): Entry => ({
      key: `logo ${logo.file}`,
      set: logo.set,
      name: logo.name,
      words: `${logo.label} logo`,
      icon: iconOf(logo),
      item: {
        type: 'node',
        label: logo.label,
        shape: 'rectangle',
        ...(logo.icon && { icon: logo.icon }),
      },
      picture: () => (
        <span className="grid size-10 place-items-center rounded-lg bg-white p-1.5">
          <img
            src={logoUrl(logo.file)}
            alt=""
            loading="lazy"
            draggable={false}
            className="max-h-full max-w-full"
          />
        </span>
      ),
    })),
  ];
}

function Tile({ entry, choosing }: { entry: Entry; choosing: boolean }) {
  const { item, name, icon } = entry;
  return (
    <button
      type="button"
      draggable={!choosing}
      title={name}
      onDragStart={(e) => {
        setDragged(item);
        e.dataTransfer.setData(DRAG_TYPE, name);
        e.dataTransfer.effectAllowed = 'copy';
      }}
      onDragEnd={() => setDragged(undefined)}
      onClick={() => void (choosing && icon ? setIcon(icon) : placeOnSelection(item))}
      className={`flex min-w-0 flex-col items-center gap-1.5 rounded-xl px-1 pb-2 pt-3 hover:bg-hover ${choosing ? '' : 'cursor-grab active:cursor-grabbing'}`}
    >
      {entry.picture()}
      <span className="w-full truncate text-center text-xs text-muted">{name}</span>
    </button>
  );
}

/** A collection under its own headings, the biggest first after those with an order of their own. */
function inSections(entries: Entry[], whole: string, limit: number) {
  const bySection = new Map<string, Entry[]>();
  for (const entry of entries) {
    const name = entry.section ?? whole;
    bySection.set(name, [...(bySection.get(name) ?? []), entry]);
  }
  let left = limit;
  return [...bySection].flatMap(([name, all]) => {
    const shown = all.slice(0, left);
    left -= shown.length;
    return shown.length > 0 ? [{ name, entries: shown }] : [];
  });
}

/** Everything that can be put in a diagram: drag it onto the canvas, or click it. */
export function InsertPanel() {
  const [chosen, setSet] = useState<SetId>(lastSet);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [loaded, setLoaded] = useState<Entry[] | 'failed'>();
  const node = useEditor((s) => s.model?.nodes.find((n) => n.id === s.selectedId));
  const line = useEditor((s) => s.selectedEdgeId !== undefined);
  const iconFor = useEditor((s) => s.model?.nodes.find((n) => n.id === s.iconFor));
  const setIconFor = useEditor((s) => s.setIconFor);

  const choosing = iconFor !== undefined;
  const typed = useMemo(() => wordsOf(query), [query]);
  const searching = typed.length > 0;
  const sets = choosing ? SETS.slice(SETS.findIndex(([id]) => id === 'icons')) : SETS;
  const set = sets.some(([id]) => id === chosen) ? chosen : 'icons';

  const drawn = DRAWN.some((e) => e.set === set);
  const needed = searching || !drawn;
  useEffect(() => {
    if (!needed || Array.isArray(loaded)) return;
    loadEntries().then(setLoaded, () => setLoaded('failed'));
  }, [needed, loaded]);

  const found = useMemo(() => {
    const all = [...(choosing ? [] : DRAWN), ...(Array.isArray(loaded) ? loaded : [])];
    if (!searching) return all.filter((e) => e.set === set);
    return all
      .map((entry) => ({ entry, fit: rank(entry, typed) }))
      .filter((x): x is { entry: Entry; fit: number } => x.fit !== undefined)
      .sort((a, b) => a.fit - b.fit)
      .map(({ entry }) => entry);
  }, [choosing, loaded, searching, set, typed]);
  const sections = searching
    ? SETS.map(([id, name]) => ({ name, entries: found.filter((e) => e.set === id) }))
        .filter(({ entries }) => entries.length > 0)
        // The kind with the best match first.
        .sort((a, b) => found.indexOf(a.entries[0]!) - found.indexOf(b.entries[0]!))
        .map(({ name, entries }) => ({
          name,
          entries: entries.slice(0, (limit / PAGE) * PER_KIND),
        }))
    : inSections(found, SETS.find(([id]) => id === set)![1], limit);
  const left = found.length - sections.reduce((sum, { entries }) => sum + entries.length, 0);

  return (
    <div className="flex h-full flex-col">
      <div className="px-5 pb-3">
        {choosing && (
          <div className="mb-3 flex items-center gap-3 rounded-xl bg-accent-soft py-2 pl-3 pr-2">
            <p className="min-w-0 flex-1 truncate text-[13px]">
              Icon for {iconFor.label || iconFor.id}
            </p>
            <button
              type="button"
              className="h-7 rounded-full px-2.5 text-xs text-muted hover:text-ink"
              onClick={() => setIconFor(undefined)}
            >
              Cancel
            </button>
          </div>
        )}
        <div className="relative">
          <MagnifyingGlass
            aria-hidden
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
          />
          <input
            type="search"
            aria-label="Search the library"
            placeholder={
              choosing ? 'Search icons and logos' : 'Search shapes, lines, icons, motion'
            }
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
              lastSet = id as SetId;
              setSet(lastSet);
              setLimit(PAGE);
            }}
            className="-mx-1.5 mt-3 flex flex-wrap"
          >
            {sets.map(([id, name]) => (
              <RadioGroup.Item
                key={id}
                value={id}
                className="h-7 rounded-full px-[7px] text-xs text-muted hover:text-ink data-[state=checked]:bg-hover data-[state=checked]:font-medium data-[state=checked]:text-ink"
              >
                {name}
              </RadioGroup.Item>
            ))}
          </RadioGroup.Root>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-4">
        {sections.map(({ name, entries }) => (
          <section key={name} aria-label={name} className="mb-5">
            {(searching || sections.length > 1 || entries[0]?.section !== undefined) && (
              <h3 className="sticky top-0 z-[1] bg-side px-1 py-1.5 text-xs font-medium text-muted">
                {name}
              </h3>
            )}
            <div className="grid grid-cols-[repeat(auto-fill,minmax(84px,1fr))] gap-1">
              {entries.map((entry) => (
                <Tile key={entry.key} entry={entry} choosing={choosing} />
              ))}
            </div>
          </section>
        ))}
        {left > 0 && (
          <button
            type="button"
            className="button mb-5 w-full"
            onClick={() => setLimit(limit + 4 * PAGE)}
          >
            Show more ({left.toLocaleString('en')} left)
          </button>
        )}
        {needed && loaded === undefined && (
          <p className="px-1 text-muted">Loading icons and logos…</p>
        )}
        {needed && loaded === 'failed' && (
          <p className="px-1 text-muted">
            The icons did not load. Check your connection, then search again.
          </p>
        )}
        {searching && Array.isArray(loaded) && found.length === 0 && (
          <p className="px-1 text-muted">Nothing is called that. Try a shorter word.</p>
        )}
      </div>
      <p className="shrink-0 border-t border-line px-5 py-3 text-xs text-muted">
        {choosing
          ? 'Click a picture to use it on this node.'
          : set === 'charts' && !searching
            ? 'Click a chart to open it as a new diagram. Undo brings yours back.'
            : line
              ? 'Click a line or a motion to change the selected connection.'
              : node
                ? searching && takesIcon(node.shape)
                  ? `Icons go on ${node.label || node.id}. Anything else is added after it.`
                  : set === 'icons' && takesIcon(node.shape)
                    ? `Click an icon to put it on ${node.label || node.id}.`
                    : `Click to add after ${node.label || node.id}, or drag onto the diagram.`
                : 'Drag onto the diagram, or click to add. FlowForge arranges it for you.'}
      </p>
    </div>
  );
}
