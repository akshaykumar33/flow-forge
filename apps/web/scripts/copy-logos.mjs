// Writes the logos to public/vendor/logos/ as single files, so a page loads only the ones its
// diagram shows. Generated, never committed (ADR-0011).
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { collectIcons, collectLogos } from './logos.mjs';

const out = new URL('../public/vendor/logos/', import.meta.url);
const { index, files, catalog } = await collectLogos();
rmSync(out, { recursive: true, force: true });
for (const set of Object.keys(index)) mkdirSync(new URL(`${set}/`, out), { recursive: true });
for (const [file, svg] of files) writeFileSync(new URL(file, out), svg);
writeFileSync(new URL('index.json', out), JSON.stringify(index));
writeFileSync(new URL('catalog.json', out), JSON.stringify(catalog));
const icons = await collectIcons();
mkdirSync(new URL('ph/', out));
for (const { name, svg } of icons) writeFileSync(new URL(`ph/${name}.svg`, out), svg);
writeFileSync(
  new URL('icons.json', out),
  JSON.stringify(icons.map(({ name, words, section }) => [name, words, section])),
);
writeFileSync(
  new URL('NOTICE.txt', out),
  `These icons and logos identify the products they name. They are trademarks of their owners, who
do not endorse FlowForge. Use them only to refer to those products, without altering them.

azure/   Microsoft Azure architecture icons, from @threeveloper/azure-react-icons.
         Terms: https://learn.microsoft.com/azure/architecture/icons/
aws/     AWS Architecture Icons, from aws-icons.
         Terms: https://aws.amazon.com/architecture/icons/
gcp/     Google Cloud icons, from @iconify-json/gcp (Apache-2.0).
         Terms: https://cloud.google.com/icons
brands/  Brand logos, from @iconify-json/logos (gilbarbara/logos, CC0-1.0).

ph/ is not a set of trademarks: general icons from Phosphor (https://phosphoricons.com), MIT.
`,
);
console.log(`wrote ${files.size} logos and ${icons.length} icons to public/vendor/logos/`);
