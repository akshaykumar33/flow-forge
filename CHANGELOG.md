# Changelog

All notable changes to FlowForge are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/). Before 1.0.0, minor versions may change public APIs.

## [Unreleased]

### Added

- Six diagram themes: `clay`, `ember`, `meadow`, `dusk`, `paper` and `ink`. The first four colour
  nodes by kind. Clay and Ember are the web editor's light and dark defaults.
- Official Azure, AWS and Google Cloud icons and about 150 brand logos in the web editor, shown
  when a diagram names the product (ADR-0011).
- Icons for every node in the web editor, chosen by service, wording or shape, with a switch to
  turn them off. Point at a node to trace its connections, or use the legend to find one kind.
- Command menu in the web editor (Ctrl/Cmd+K or `/`): find a node, open, export, switch theme.
- Diagram titles, used to name exported files; Mermaid syntax colours; errors underlined in the
  source; a scrubber for flow playback; layouts for small screens.
- Flow playback in the web editor: glowing connections and moving packets follow the arrows stage
  by stage, with play, pause, step, reset, speed and "from this node". It respects reduced motion
  and never affects exports.
- `@flowforge/simulator`: `planFlow` orders a diagram's connections, plus the playback state
  machine (ADR-0009).
- Web editor: open Mermaid, Markdown and FlowForge JSON files (button or drag and drop), rename
  labels from a naming rule with a before/after preview, find nodes with `/`, a minimap for large
  diagrams, PNG export, and automatic saving in the browser. Opening a document can be undone.
- Web editor: accept or ignore suggested services in the inspector, with undo and redo (buttons
  and Ctrl/Cmd+Z). Decisions are kept by node id and survive source edits.
- Web editor (`apps/web`, ADR-0008): live preview, problems list, outline, inspector, pan and
  zoom, themes, and SVG, Mermaid and JSON export. Static and client-only.

### Changed

- Icon and label are now sized and centred together, so they stay inside circles and diamonds.
- Redesigned the web editor (ADR-0010): one resizable sidebar, an inspector that appears on
  selection, a floating player, and an interface that follows the diagram's theme.
- `@flowforge/layout` accepts an `elk` instance, so browsers can run ELK in a real worker; the
  built-in engine now loads lazily.

### Security

- Updated Next.js, DOMPurify, Vite, es-toolkit, cross-spawn and other dependencies to releases
  without known advisories.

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

[0.2.0]: https://github.com/akshaykumar33/flow-forge/releases/tag/v0.2.0
[0.1.0]: https://github.com/akshaykumar33/flow-forge/releases/tag/v0.1.0
