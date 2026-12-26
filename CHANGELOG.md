# Changelog

All notable changes to FlowForge are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/). Before 1.0.0, minor versions may change public APIs.

## [Unreleased]

## [0.4.0] - 2026-12-26

Fourth preview: draw on the canvas, and twelve more kinds of chart. Try the editor at
<https://flow-forge-two-eta.vercel.app>. Packages are not yet published to npm; build them from
source.

### Changed, and may need action

- `NodeShape` in `@flowforge/core` has new values. Code that switches over every shape needs to
  handle them, and JSON models that use them cannot be read by 0.3.0 or older.
- Arrows end on the shape itself. They used to stop beside the sloping sides of diamonds, hexagons
  and similar shapes, so SVG output for those differs from 0.3.0.
- The editor draws rounded lines by default. The CLI still draws sharp ones.

### Added

- **Drawing on the canvas** (ADR-0014). Every change is written into the Mermaid source and can be
  undone.
  - Drag shapes, icons and logos in from the Insert panel. Drag from a selected node to connect it,
    double-click to rename, and press Delete to remove.
  - Drag any box and it stays there, while nothing else moves (ADR-0016). Lines follow, boxes line
    up with their neighbours, and a box dropped in a group joins it. "Tidy up" brings automatic
    layout back.
  - Select an area by dragging over the empty canvas, then move, align, space out, duplicate or
    delete everything in it. Shift adds to the selection and Alt+Shift takes away from it.
  - Duplicate (Ctrl+D, or Alt-drag), copy, cut and paste. What is copied is Mermaid text, and
    flowcharts from anywhere else can be pasted in.
  - Resize a box by its corners, move it with the arrow keys, and right-click for a menu.
  - Move the view with the space bar, the right or middle mouse button, or the hand tool (H; V goes
    back to selecting). On a touch screen a finger moves the view until you pick Select.
- **Charts** in the editor (ADR-0017): sequence, database (ER), class, state, mind map, Gantt, pie,
  timeline, user journey, Git graph, quadrant, and bar and line. Start one from Insert > Charts or
  the command menu. They follow the theme and export as PNG, SVG and Mermaid.
- **A library with one search** (ADR-0015): 73 shapes, 25 kinds of line, 11 animations, 1,512
  general icons and 3,135 product logos. Any node can have any icon or logo.
- **Every shape in Mermaid 12**, in the editor, the CLI and Mermaid export (ADR-0012), and 20 that
  Mermaid does not have, such as star, server and speech bubble. Other Mermaid tools show those as a
  plain box.
- **Looks**, in the theme menu and the CLI (ADR-0013): sharp, rounded or curved lines
  (`--connectors`), plain, soft, bold or outline colours (`--fill`), and a flat, shadow or
  hand-drawn finish (`--finish`).
- **Motion**: light that runs along the arrows, and animations for single connections and nodes.
  Export it with "Animated SVG" or `flowforge render --animate`. It stays still for people who asked
  for less motion, and in PNGs.
- `editSource` in `@flowforge/parser` makes one change in Mermaid text and keeps the rest as
  written. `drawChart` draws the other kinds of chart, in browsers only.
- An order handling example.

### Fixed

- Dropdowns in the naming panel follow the theme instead of using the browser's own list.

### Known limitations

- The twelve new charts are changed as text, not by dragging. Icons, playback, animation and JSON
  export are for flowcharts, and so are the CLI and the packages.
- The editor is tested in Chromium only, not yet in Firefox, Safari or with a screen reader.
- Pinch to zoom is not supported on touch screens.
- SVG exports name their fonts but do not embed them. PNG exports from the editor do.
- Product logos are trademarks of their owners. Review each provider's terms before hosting the
  editor yourself.

## [0.3.0] - 2026-12-25

Third preview: a web editor that plays your diagrams. No breaking changes to the CLI or packages.
Packages are not yet published to npm; build from source, then run
`pnpm --filter @flowforge/web dev` to open the editor.

### Added

- **Web editor** (`apps/web`): type Mermaid and see the diagram as you type. It is a static site,
  so diagrams never leave your browser (ADR-0008, ADR-0010).
  - Open Mermaid, Markdown and FlowForge JSON files, by button or by dropping them on the page.
  - Command menu (Ctrl/Cmd+K or `/`) to find a node, open, export or switch theme.
  - Outline, a details panel for the selected node, a minimap, and layouts for small screens.
  - Errors underlined in the source, undo and redo, and automatic saving in the browser.
  - Naming rules with a before and after preview, and suggested services to accept or ignore.
  - Export to PNG, SVG, Mermaid and JSON. Files are named after the diagram's title.
- **Flow playback**: connections glow and packets move along the arrows, stage by stage, with play,
  pause, step, scrub, speed and "play from here". It shows the order of connections, not real
  timing, respects reduced motion and never affects exports (ADR-0009).
- **Official icons and logos** in the web editor for Azure, AWS and Google Cloud services and about
  150 brands, shown only when a diagram names the product. Other nodes get a generic drawing. The
  files are not part of the `@flowforge` packages (ADR-0011).
- **Tracing**: point at a node to see what it connects to, or pick a kind of node in the legend.
- Six diagram themes, also in the CLI: `clay`, `ember`, `meadow`, `dusk`, `paper` and `ink`. The
  first four colour nodes by kind. In the CLI, tag the services first:
  `transform a.mmd --recognize --format json -o a.json`, then `render a.json --theme clay`.
- `@flowforge/simulator`: `planFlow` orders a diagram's connections, plus the playback state
  machine.
- `@flowforge/renderer`: generic icons (`glyphFor`, `glyphBadge`) and optional `tones` in themes.
- `@flowforge/layout` accepts an `elk` instance, so browsers can run ELK in a real worker. The
  built-in engine now loads only when used.

### Fixed

- Icons no longer spill out of circles, diamonds and other shapes. Diagrams made with
  `--icon-pack` place icon and label slightly differently as a result. Diagrams without icons are
  unchanged.

### Security

- Updated Next.js, DOMPurify, Vite, es-toolkit, cross-spawn and other dependencies to releases
  without known advisories.

### Known limitations

- The editor is tested in Chromium only, not yet in Firefox, Safari or with a screen reader.
- Pinch to zoom is not supported on touch screens.
- Product logos are trademarks of their owners. Review each provider's terms before hosting the
  editor publicly.
- SVG exports name their fonts but do not embed them. PNG exports from the editor do.
- Flowcharts only. Playback cannot be exported yet.

## [0.2.0] - 2026-10-31

Second preview: more themes, PNG export, and cloud service awareness. Packages are not yet
published to npm; build from source.

### Added

- Three more themes: cloud-architecture, blueprint and minimal-technical.
- PNG export: `flowforge render --format png -o file.png`, with `--scale` (default 2x).
- `@flowforge/providers`: 60 Azure, AWS and Google Cloud services and generic categories.
- `flowforge render --icon-pack <provider>:<folder>` draws official icons from packs you
  downloaded (FlowForge bundles none). Icons are embedded as images and never inlined.
- `flowforge transform --recognize [--provider azure|aws|gcp]` tags nodes with the services they
  name. Names several providers share, or single words inside longer labels, become suggestions;
  generic words such as "database" only get a category.

### Changed

- `flowforge transform --json` prints one JSON report with changes, suggestions and diagnostics,
  also when the input is invalid.

### Known limitations

- Icon-pack matching is tested with files that follow each provider's naming, not yet with the
  real downloaded packs. Run `render -v` to see how many services a pack matched.
- Edges can bunch together where many leave one node.
- Flowcharts only; no web editor or animation yet.
- PNG export uses `@resvg/resvg-js` (MPL-2.0), a CLI-only dependency.

## [0.1.0] - 2026-10-25

First preview. Packages are not yet published to npm; build from source.

### Added

- Parse Mermaid flowcharts (all classic shapes, arrowheads, line styles, nested subgraphs) into a
  validated, deterministic model, with line-numbered syntax errors.
- Export the model back to Mermaid, reporting anything Mermaid cannot represent instead of
  dropping it.
- Guarded transforms (naming templates, tidy labels) with diff, undo and revert. Transforms that
  would change the graph's structure are rejected.
- Automatic layout with ELK and readability checks for overlaps, edge crossings, clipping and
  oversized canvases.
- Sanitised SVG rendering in enterprise-light, enterprise-dark and high-contrast themes.
- The `flowforge` CLI: `validate`, `inspect`, `transform`, `diff` and `render`.

### Fixed

- Mermaid entity codes such as `#quot;` in labels no longer reach the model as garbage text.
- The build script works on Linux; an unquoted glob was expanded by the shell.

### Known limitations

- Flowcharts only. Sequence, ER, class and state diagrams are not supported yet.
- No cloud provider icons, web editor or animation yet.
- PNG export and the remaining themes from the roadmap are not available yet.
- Layout uses `elkjs`, licensed EPL-2.0 or GPL-3.0-or-later (see ADR-0006).

[0.4.0]: https://github.com/akshaykumar33/flow-forge/releases/tag/v0.4.0
[0.3.0]: https://github.com/akshaykumar33/flow-forge/releases/tag/v0.3.0
[0.2.0]: https://github.com/akshaykumar33/flow-forge/releases/tag/v0.2.0
[0.1.0]: https://github.com/akshaykumar33/flow-forge/releases/tag/v0.1.0
