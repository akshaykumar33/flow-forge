# ADR-0011: official icons and logos in the web editor

Status: accepted, 2026-12-26. Replaces points 1 and 4 of ADR-0007 for the web editor only.

## Context

ADR-0007 kept official provider icons out of FlowForge because no provider clearly allows shipping
them inside software. The owner has since decided that the editor should show official icons and
brand logos without any setup, using published icon libraries.

## Decision

1. The web editor serves official Azure, AWS and Google Cloud icons and about 150 brand logos.
   They come from npm packages: `@threeveloper/azure-react-icons`, `aws-icons`,
   `@iconify-json/gcp` and `@iconify-json/logos`.
2. **The files are not in the repository or in any published `@flowforge` package.** A script writes
   them to `public/vendor/logos/` at build time, with a notice naming the owners and their terms.
   The CLI still uses the user's own icon packs (ADR-0007).
3. **A logo appears only when the diagram names the product**: a recognised service, a label that
   starts with the provider, a known brand, or a full service name inside a group named after the
   provider. Everything else keeps a generic drawing.
4. Each logo is its own file, so a page loads only those it shows. If one cannot be loaded, the
   drawing is used.
5. Logos are not recoloured, cropped or distorted. On dark themes brand logos sit on a white tile.

## Consequences

- **Open risk.** The packages' MIT, Apache and CC0 licences cover their own work and cannot grant
  rights in the trademarks. Showing the icons in diagrams is what the providers allow; hosting the
  files in a public app is not clearly covered. Review each provider's terms before a public or
  commercial launch. Removing one provider means deleting its line in `scripts/logos.mjs`.
- The static site grows by about 7.5 MB on disk, but a page downloads only a few kilobytes of it.
- The Azure package follows Microsoft's 2024 icon set, so newer services may lack an icon.
