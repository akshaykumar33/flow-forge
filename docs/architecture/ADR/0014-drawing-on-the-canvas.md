# ADR-0014: drawing on the canvas

Status: accepted, 2026-12-26.

## Context

The owner wants to build diagrams by dragging and clicking, as in draw.io and Eraser. Until now the
canvas only showed what the Mermaid source said.

## Decision

1. **Mermaid stays the only place a diagram is stored.** Every action on the canvas is an `Edit`
   that `editSource` (`@flowforge/parser`) turns into new source text.
2. **Small edits, always checked.** `editSource` tries the smallest text changes first and parses
   each one. A change counts only if the result is exactly the old diagram with that edit made.
3. **Rewriting is the last resort.** Some edits have no small form, such as removing one arrow from
   `a & b --> c`. Then the whole diagram is written again. That loses comments and Mermaid styles, so
   the editor says so, and undo brings them back. If even that is not exact, nothing changes.
4. **Every edit is one undo step.**
5. **Everything has a keyboard path.** The inspector can rename, reshape, regroup, connect and
   delete; library tiles are buttons.
6. **FlowForge still arranges the diagram.** Where an item is dropped decides what it connects to
   and which group it joins, not its exact position.

## Options not taken

- **React Flow, tldraw, JointJS or a similar canvas library.** Each brings its own document format
  and drawing. We would have two pictures to keep the same: theirs on screen and ours in exports.
- **Always writing the whole source again.** Simple, but every click would drop comments and
  restyle text the user wrote.

## Consequences

- Each attempt costs one parse. Attempts are capped at 16 per edit.
- Free placement needs somewhere to keep positions, which Mermaid does not have. That is a separate
  decision.
