# ADR-0016: boxes placed by hand

Status: accepted, 2026-12-26.

## Context

FlowForge arranged every diagram itself (ADR-0006). People who draw expect to drag one box and have
it stay there, while nothing else moves. ADR-0014 says the Mermaid source is the only place a
diagram is stored, and Mermaid has no syntax for positions.

## Decision

1. **A position is a class with a fixed name**, as in ADR-0015: `class a at-120-m40` puts the middle
   of `a` at (120, -40), where `m` is a minus sign. A size is `class a size-200-90`. Other Mermaid
   tools ignore both and arrange the diagram their own way.
2. **The first move fixes every box.** All of them are written down where they are at that moment.
   With only the moved one fixed, automatic layout would rearrange the others around it.
3. **When any box has a position, ELK is not used.** Boxes go where the source says. One without a
   position, such as a line typed in the source, goes next to what it is connected to. Groups are
   drawn around their members.
4. **FlowForge draws the lines itself** in that case. For each one it compares the routes between
   two sides of the two boxes and takes the cheapest: short, few corners, through no other box.
5. **"Tidy up" removes all positions**, which brings automatic layout back. Undo works as always.

## Options not taken

- **Fixing boxes inside ELK.** Its interactive mode keeps the order of boxes but not their
  positions, so they would still jump.
- **Positions in browser storage.** They would be lost when the source is copied or shared.
- **A full path search for lines.** It would find a way through any maze, but its cost grows fast
  with the size of the diagram, and it runs on every drop.

## Consequences

- Moving one box adds a line to the source for every box.
- Boxes may overlap if someone puts them on top of each other.
- Above 80 boxes, lines are no longer led around other boxes, only drawn the shortest way.
- A group cannot be empty in Mermaid, so dragging out its only member takes the group along.
