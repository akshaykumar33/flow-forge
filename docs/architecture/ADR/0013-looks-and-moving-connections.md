# ADR-0013: looks and moving connections

Status: accepted, 2026-12-26.

## Context

The owner asked for the range of styles and effects found in Eraser and draw.io, and for animation
that can be shared outside the editor.

## Decision

1. **A look is separate from a theme.** Themes hold colours. A look holds the line style, the way
   nodes are filled and the finish, so every look works with every theme.
2. **A look never changes the layout or the content.** Curves only cut corners, by less than the
   space layout keeps between lines and nodes, so a curve cannot cross a node.
3. **Text colour follows the fill.** A test checks WCAG AA contrast for every theme, fill and kind.
4. **The hand-drawn finish is computed, not random.** The wobble depends only on position, so the
   same diagram always gives the same file.
5. **Shadows are three faint copies of the shape**, not a blur filter, which makes panning slow.
6. **Movement is CSS inside the SVG**, not SMIL or script. It plays in `<img>`, respects reduced
   motion, and programs that ignore it show the still diagram. Lines with no arrow, or an arrow at
   both ends, do not move, because the diagram does not say which way they go.

## Options not taken

- **rough.js** for the hand-drawn finish: a dependency for about 40 lines, and random by default.
- **GIF or video export**: larger files with fixed resolution. Still possible later.

## Consequences

- An SVG made with `animate` contains a `<style>` element. Ordinary files still contain none.
- The movement means direction only. Step-by-step playback (ADR-0009) is still editor-only.
- The hand-drawn finish names the Patrick Hand font (OFL). The editor ships it; elsewhere text uses
  the theme's font unless it is installed.
