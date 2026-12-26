# ADR-0017: Let Mermaid draw the diagrams that are not flowcharts

Status: accepted, 2026-12-26.

## Context

FlowForge parses flowcharts into its own model, then lays them out and draws them itself. People
also want sequence, database, class, state, Gantt and other charts. Each has its own grammar,
layout and drawing rules, so building a model for every one would take far longer than drawing them.
Mermaid is already a dependency of the parser and draws them all.

## Options considered

1. **A FlowForge model, layout and renderer per chart type.** Full control and editing on the
   canvas, but a large amount of work before the first extra type is useful.
2. **Mermaid draws them, in colours taken from the FlowForge theme.** Every type at once, but no
   nodes to select, drag or recognise, and Mermaid decides the layout.

## Decision

Option 2, in the web editor only. When the parser reports a type it does not support, the pipeline
asks `drawChart` in `@flowforge/parser` for an SVG. It is drawn with `securityLevel: 'strict'` and
SVG text. Anything it could fetch is removed, and the canvas sanitises it like every other drawing.

The source stays standard Mermaid and the only copy of the chart. The libraries and the CLI still
refuse these types, because Mermaid needs a browser to measure text.

## Consequences

- All of Mermaid's chart types work in the editor, in every theme, with PNG, SVG and Mermaid export.
- They are changed as text. Dragging, the inspector, logos, flow playback, animated SVG and model
  export are for flowcharts, and the editor says so instead of doing nothing.
- Links and pictures inside a chart are left out of the drawing.
- Text in an SVG export uses the reader's fonts, as before. PNG export has the right fonts.
- A type that needs editing on the canvas can get its own model later without changing its source.
