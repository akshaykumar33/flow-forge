# FlowForge

FlowForge turns Mermaid diagrams into a typed, validated graph model, the foundation for polished,
provider-aware architecture diagrams.

> **Status: early development (Phase 6 of 8 in progress).** FlowForge parses, validates,
> transforms, recognises cloud services in, compares, re-exports, lays out and renders Mermaid
> **flowcharts** to SVG or PNG, from code, the `flowforge` CLI, or an early browser editor.
> The editor can play a diagram's flow; behaviour simulation does not exist yet. See [PROJECT_STATUS.md](PROJECT_STATUS.md) for
> exactly what works.

**Try it:** <https://flow-forge-two-eta.vercel.app>. Diagrams stay in your browser.

## What works today

- Parse `flowchart` / `graph` source into a renderer-independent model: nodes, edges, nested
  subgraphs, all 53 Mermaid shapes (documents, clouds, buckets, people, notes and more), arrow heads and line styles, with Mermaid's own IDs preserved.
- Syntax errors come back as diagnostics with a line number, never as thrown exceptions.
- Export the model back to Mermaid. Anything Mermaid cannot carry is reported, not dropped.
- Rename labels with naming templates, with diff, undo and revert. Transforms can change how a
  diagram reads, never its structure.
- Deterministic output: the same input always produces the same bytes.
- Input limits for source size and edge count.

The browser editor also draws the other Mermaid charts (sequence, ER, class, state, mind map, Gantt,
pie, timeline and more) in the same themes. They are edited as text, not by dragging, and the
libraries and CLI do not support them (ADR-0017).

Not supported yet: per-node source positions.

## Quickstart (from source)

Requires Node 20.11+ and pnpm 10.

```sh
git clone <repository-url> flow-forge
cd flow-forge
pnpm install
pnpm build
pnpm test
```

## Command line

After `pnpm build`, run the CLI with `node packages/cli/dist/bin.js` (the `flowforge` binary
once published). Input is a Mermaid file, a `.json` model, or `-` for stdin.

```sh
flowforge validate diagram.mmd
# diagram.mmd:3:4: error syntax-error: Parse error on line 3: Expecting 'TAGEND', ..., got 'SQS'

flowforge inspect diagram.mmd            # summary; --json prints the full model
flowforge transform diagram.mmd --template "{env}-{label}" --env prod --case kebab -o out.mmd
flowforge transform diagram.mmd --recognize --format json -o tagged.json   # tag cloud services
flowforge render diagram.mmd --icon-pack aws:./Asset-Package -o diagram.svg  # icons from your pack
flowforge diff before.mmd after.mmd      # exit 1 when they differ, like diff(1)
flowforge render diagram.mmd --theme enterprise-dark -o diagram.svg
flowforge render diagram.mmd --theme blueprint --format png -o diagram.png
```

| Exit code | Meaning                                  |
| --------- | ---------------------------------------- |
| 0         | Success                                  |
| 1         | Invalid diagram, or `diff` found changes |
| 2         | Usage error                              |
| 3         | File could not be read or written        |

Global flags: `--json`, `-q/--quiet`, `-v/--verbose`. `transform` refuses to overwrite its own
input unless you pass `--force`. Run `flowforge --help` for every option.

## Library usage

Packages are not published to npm yet. Inside this workspace:

```ts
import { parse } from '@flowforge/parser';
import { serializeModel } from '@flowforge/core';

const result = await parse(`flowchart LR
  user((User)) -->|HTTPS| api[API]
  api --> db[(Orders DB)]`);

if (result.ok) {
  console.log(serializeModel(result.model));
} else {
  for (const d of result.diagnostics) {
    console.error(`${d.range?.startLine ?? '?'}: ${d.message}`);
  }
}
```

`result.model.nodes` for that source:

```json
[
  { "id": "user", "label": "User", "shape": "circle", "inferences": [] },
  { "id": "api", "label": "API", "shape": "rectangle", "inferences": [] },
  { "id": "db", "label": "Orders DB", "shape": "cylinder", "inferences": [] }
]
```

### Parse options

| Option            | Default   | Effect                                                   |
| ----------------- | --------- | -------------------------------------------------------- |
| `maxSourceLength` | 1,000,000 | Sources longer than this are rejected before parsing.    |
| `maxEdges`        | 2,000     | Mermaid stops parsing once a diagram exceeds this count. |

## Packages

| Package                 | Purpose                                                                                        |
| ----------------------- | ---------------------------------------------------------------------------------------------- |
| `@flowforge/core`       | Graph model types, validation, diagnostics, serialisation                                      |
| `@flowforge/parser`     | Mermaid source to model and back (`parse`, `toMermaid`); the only package that imports Mermaid |
| `@flowforge/transforms` | Guarded transforms, naming profiles, model diff, undo/redo history                             |
| `@flowforge/providers`  | Azure, AWS and Google Cloud service registry and cautious recognition (no icons, ADR-0007)     |
| `@flowforge/layout`     | ELK layout and readability checks                                                              |
| `@flowforge/renderer`   | Themed, sanitised SVG output (12 themes)                                                       |
| `@flowforge/simulator`  | Flow order and playback state; visual playback only, no timing model yet (ADR-0009)            |
| `@flowforge/cli`        | The `flowforge` command                                                                        |

## Development

| Command             | What it does                      |
| ------------------- | --------------------------------- |
| `pnpm build`        | Build all packages                |
| `pnpm test`         | Run unit and integration tests    |
| `pnpm typecheck`    | Type-check every package          |
| `pnpm lint`         | ESLint                            |
| `pnpm format:check` | Prettier check                    |
| `pnpm check:cycles` | Fail on package dependency cycles |

## Documentation

- [Architecture](docs/architecture/SYSTEM_ARCHITECTURE.md) and
  [decision records](docs/architecture/ADR/)
- [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [License](LICENSE) (MIT)

## Cloud icons

The `@flowforge` packages and the CLI ship **no** Azure, AWS or Google Cloud icons: their terms allow the icons in
architecture diagrams but not redistribution inside software ([ADR-0007](docs/architecture/ADR/0007-provider-icons-not-bundled.md)).
The web editor does show them, from published icon libraries added at build time
([ADR-0011](docs/architecture/ADR/0011-official-logos-in-the-web-editor.md)). Review each provider's
terms before hosting it publicly.

For the CLI, download the official packs yourself, accepting each provider's terms, and point `render` at them:

| Provider     | Official pack                                                                           | Example flag                                     |
| ------------ | --------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Azure        | [Azure architecture icons](https://learn.microsoft.com/en-us/azure/architecture/icons/) | `--icon-pack azure:./Azure_Public_Service_Icons` |
| AWS          | [AWS Architecture Icons](https://aws.amazon.com/architecture/icons/)                    | `--icon-pack aws:./Asset-Package`                |
| Google Cloud | [Google Cloud icons](https://cloud.google.com/icons)                                    | `--icon-pack gcp:./gcp-icons`                    |

Nodes whose label clearly names a service (see `transform --recognize`) get the matching icon
above their label. Icons are embedded as images, so scripts inside an icon file cannot run.

## Web editor

A browser editor lives in `apps/web`. The diagram fills the page; a sidebar holds the Mermaid
source, an outline and naming rules, and details appear when you select a node. It is a static
site with no server, so diagrams never leave your browser.

```sh
pnpm build                              # builds the packages the editor uses
pnpm --filter @flowforge/web dev        # http://localhost:3000
pnpm --filter @flowforge/web e2e        # Playwright tests against the static build
```

Works today: live preview while typing, problems with line numbers (click to jump), opening
Mermaid, Markdown and JSON files, naming rules with a preview of every rename, accepting or
ignoring suggested services, drawing by drag and drop with a searchable library of shapes, lines, icons, logos and animations, with boxes you can place,
align, copy and resize by hand, undo and redo, a command menu (Ctrl/Cmd+K or `/`), a minimap, twelve themes, and
export to SVG, PNG, Mermaid and JSON. Your work is saved in this browser only. Not yet: icon
packs, several saved projects and animated export.

Press play on the canvas to watch the flow: packets travel along the connections in the order the
arrows give, from the start or from the selected node. This shows the order of connections, not
real timing. With reduced motion turned on, stages light up without movement.
