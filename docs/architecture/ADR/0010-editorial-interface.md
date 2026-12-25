# ADR-0010: an editorial interface on Radix primitives

Status: accepted, 2026-12-25. Replaces point 2 of ADR-0008 ("interface primitives are written in
the app").

## Context

The first editor surrounded the diagram with four bordered panels and a crowded toolbar. The owner
asked for a minimal, editorial interface with the best available components.

## Decision

1. **The diagram is the page.** One resizable sidebar holds source, outline and naming. The
   inspector exists only while a node is selected, and the diagram makes room for it.
2. **Accessible primitives come from libraries**: Radix UI (menus, dialogs, popovers, sliders,
   tabs, tooltips), cmdk (command menu), Sonner (notifications) and react-resizable-panels. All are
   MIT and unstyled or nearly so; the look is ours, in `app/globals.css`.
3. **Two typefaces, self-hosted**: Newsreader for titles and the playback caption, Inter for
   everything else (both OFL-1.1, about 106 KB together for Latin text). Code uses the system's
   monospace font.
4. **One neutral ramp and one spot colour.** Blue means selection or flow, nothing else.
5. **The interface follows the diagram theme.** Two new renderer themes, Paper and Ink, are the
   editor's light and dark defaults. The CLI default is unchanged.
6. **Everything is reachable from the command menu** (Ctrl/Cmd+K, or `/`).

## Consequences

- Undo, redo and the exact zoom controls are hidden on small screens; pinch and shortcuts remain
  future work there.
- Exported files name Inter but do not embed it. Without Inter installed, viewers use their own
  interface font, and text still fits because boxes are sized from an estimate, not from a font.
