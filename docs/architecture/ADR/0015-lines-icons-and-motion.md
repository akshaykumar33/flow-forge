# ADR-0015: figures, icons and motion in the source

Status: accepted, 2026-12-26.

## Context

The owner wants every kind of line, shape, icon and animation, found from one search. Mermaid has
syntax for some of these. ADR-0014 says the Mermaid source is the only place a diagram is stored.

## Decision

1. **Use Mermaid's own syntax wherever it has one.** Lines are its arrows. Corners and the two
   built-in animations are connection settings: `e1@{ animation: fast, curve: basis }`. Icons are
   its `icon` field, with names that Mermaid's icon packs also use: `icon: "ph:bell-duotone"`.
2. **Everything else is a class with a fixed name.** `class a shape-star`, `class e1 motion-comet`.
   Mermaid accepts a class it has no style for and ignores it, so the source still opens elsewhere:
   a star becomes a box and a comet a still line.
3. **Icon names are checked.** They become file names, so only a pack and a name made of lowercase
   letters, digits and single hyphens are accepted.
4. **A logo chosen by hand is shown; one is never guessed from the wider set.** Only the short list
   in `scripts/logos.mjs` is recognised from words in a label.
5. **Motion is CSS inside the SVG.** What moves is invisible until the style sheet shows it, so
   print, PNG and people who ask for less motion get the still drawing.

## Options not taken

- **A comment such as `%% flowforge: {...}`.** Mermaid drops comments when parsing, so we would
  need a second parser, and editing by hand would be harder.
- **A separate file for extras.** The source alone would no longer be the diagram.

## Consequences

- A connection needs a name to be bent or animated, so it gets one: `e1`, `e2`.
- Mermaid's own renderer draws a node with an `icon` in its icon style, and only if that icon pack
  is loaded there.
