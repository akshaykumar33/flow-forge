# ADR-0012: every Mermaid shape, from one outline each

Status: accepted, 2026-12-26.

## Context

The owner asked for the variety of shapes found in tools such as Eraser and draw.io. Mermaid 12
already has syntax for 53 shapes; FlowForge drew 14 and replaced the rest with a dashed box. ELK
lays out boxes only, so arrows stopped beside the sloping sides of a diamond.

## Options considered

1. **A FlowForge syntax for shapes.** Unlimited choice, but the source would no longer be Mermaid.
2. **Reuse Mermaid's own shape drawing.** It needs a DOM, D3 and Mermaid's styles, so the CLI and
   themes could not use it.
3. **Draw Mermaid's shapes ourselves.** More code, no new syntax or dependency.

## Decision

Option 3. Shapes are written in standard Mermaid, and other tools can still read the file.

- `shapeOutline` in `@flowforge/layout` is the one description of each shape. The renderer draws
  it, and layout moves both ends of every arrow onto it, so the two cannot disagree.
- Sizing reserves room for each shape's decoration. A test puts short and long labels, with and
  without icons, in every shape and checks that the words fit and the arrows touch.
- Seven small symbols (start, stop, junction, summary, fork, collate, bolt) are drawn without a
  label, as Mermaid does. A label the user wrote is reported and stays in the tooltip and outline.
- The artwork is our own. Nothing is copied from Eraser, draw.io or Mermaid.

## Consequences

- Mermaid's `icon` and `img` nodes are still drawn as boxes with their label.
- A new Mermaid shape makes a parser test fail until it is added here.
- The model version stays 1: old files still load, but older versions cannot read new shapes.
