import { resolve } from 'node:path';
import { checkReadability, layoutModel } from '@flowforge/layout';
import {
  iconsForModel,
  indexIconPack,
  recognizeServicesTransform,
  type IconIndex,
  type ProviderId,
} from '@flowforge/providers';
import {
  CONNECTORS,
  DEFAULT_LOOK,
  FILLS,
  FINISHES,
  renderSvg,
  themes,
  type Look,
  type ThemeId,
} from '@flowforge/renderer';
import { runTransform } from '@flowforge/transforms';
import { formatDiagnostic, json } from '../format.js';
import { CliError, EXIT, loadDiagram, type CliIo } from '../io.js';
import type { GlobalOptions } from '../options.js';

export interface RenderOptions extends GlobalOptions {
  format: string;
  theme?: string | undefined;
  connectors?: string | undefined;
  fill?: string | undefined;
  finish?: string | undefined;
  animate?: boolean | undefined;
  /** PNG pixel density relative to the SVG's CSS pixels. */
  scale?: string | undefined;
  /** `<provider>:<folder>` entries pointing at the user's downloaded official icon packs. */
  iconPack?: string[] | undefined;
  output?: string | undefined;
  force: boolean;
}

/**
 * Lays out and renders a diagram to SVG or PNG. The file is written even when readability checks
 * find errors, so the problem can be seen, but the exit code is then 1.
 */
export async function render(io: CliIo, file: string, options: RenderOptions): Promise<number> {
  if (options.format !== 'svg' && options.format !== 'png') {
    throw new CliError(
      `--format must be "svg" or "png" for render, got "${options.format}".`,
      EXIT.usage,
    );
  }
  if (options.format === 'png' && options.output === undefined) {
    throw new CliError('PNG output is binary: pass -o <file.png>.', EXIT.usage);
  }
  const scale = Number(options.scale ?? '2');
  if (!(scale >= 0.25 && scale <= 8)) {
    throw new CliError(
      `--scale must be a number from 0.25 to 8, got "${options.scale}".`,
      EXIT.usage,
    );
  }
  if (options.animate && options.format === 'png') {
    throw new CliError('--animate needs --format svg: a PNG cannot move.', EXIT.usage);
  }
  const look: Look = {
    connectors: choice('connectors', options.connectors, CONNECTORS, DEFAULT_LOOK.connectors),
    fill: choice('fill', options.fill, FILLS, DEFAULT_LOOK.fill),
    finish: choice('finish', options.finish, FINISHES, DEFAULT_LOOK.finish),
  };
  const packs = (options.iconPack ?? []).map(parseIconPack);
  const themeIds = Object.keys(themes);
  const theme = options.theme ?? 'enterprise-light';
  if (!themeIds.includes(theme)) {
    throw new CliError(
      `--theme must be one of ${themeIds.join(', ')}; got "${theme}".`,
      EXIT.usage,
    );
  }
  if (options.output !== undefined && file !== '-' && !options.force) {
    if (resolve(io.cwd, options.output) === resolve(io.cwd, file)) {
      throw new CliError(
        'Refusing to overwrite the input file. Choose another --output, or pass --force.',
        EXIT.usage,
      );
    }
  }

  const loaded = await loadDiagram(io, file);
  const report = (d: Parameters<typeof formatDiagnostic>[1]) => {
    if (d.severity === 'error' || !options.quiet) io.stderr(formatDiagnostic(loaded.name, d));
  };
  loaded.diagnostics.forEach(report);
  if (!loaded.model) return EXIT.failed;

  let model = loaded.model;
  let icons: Record<string, string> = {};
  if (packs.length > 0) {
    // Icons need to know which service each node is; only certain recognitions are used.
    const recognised = runTransform(recognizeServicesTransform, model, {});
    if (recognised.ok) model = recognised.model;
    const indexes: IconIndex[] = [];
    for (const pack of packs) {
      let files;
      try {
        files = await io.readSvgFiles(resolve(io.cwd, pack.dir));
      } catch (error) {
        if (error instanceof CliError) throw error;
        throw new CliError(`Cannot read icon pack ${pack.dir}: ${String(error)}.`, EXIT.io);
      }
      const report = indexIconPack(pack.provider, files);
      indexes.push(report.index);
      if (options.verbose) {
        io.stderr(
          `${pack.dir}: ${files.length} SVG files, icons for ${report.index.size} ${pack.provider} services\n`,
        );
      }
    }
    icons = iconsForModel(model, indexes);
  }

  const started = performance.now();
  const { layout, diagnostics: layoutNotes } = await layoutModel(model, {
    iconNodeIds: new Set(Object.keys(icons)),
  });
  const elapsed = performance.now() - started;
  const findings = [...layoutNotes, ...checkReadability(model, layout)];
  if (!options.json)
    findings.filter((d) => d.severity !== 'info' || options.verbose).forEach(report);

  const svg = renderSvg(model, layout, {
    theme: theme as ThemeId,
    icons,
    ...look,
    animate: options.animate ?? false,
  });
  if (options.output !== undefined) {
    try {
      const target = resolve(io.cwd, options.output);
      if (options.format === 'png') await io.writeBytes(target, await svgToPng(svg, scale));
      else await io.writeText(target, svg);
    } catch (error) {
      throw new CliError(`Cannot write ${options.output}: ${String(error)}.`, EXIT.io);
    }
  } else {
    io.stdout(svg);
  }

  if (options.json) {
    io.stderr(json({ width: layout.width, height: layout.height, diagnostics: findings }));
  } else if (options.verbose) {
    io.stderr(
      `${loaded.name}: laid out ${loaded.model.nodes.length} nodes in ${Math.round(elapsed)} ms, ${Math.ceil(layout.width)}×${Math.ceil(layout.height)} px\n`,
    );
  }
  return findings.some((d) => d.severity === 'error') ? EXIT.failed : EXIT.ok;
}

/**
 * Generic-family fonts per OS. resvg does not walk a font-family list like browsers do: when the
 * first family is missing it jumps to its generic fallback, which can be a condensed face, so the
 * generics are pointed at each platform's standard UI and code fonts.
 */
const FALLBACK_FONTS: Record<string, { sans: string; mono: string }> = {
  win32: { sans: 'Segoe UI', mono: 'Consolas' },
  darwin: { sans: 'Helvetica Neue', mono: 'Menlo' },
};
const LINUX_FONTS = { sans: 'DejaVu Sans', mono: 'DejaVu Sans Mono' };

/**
 * Rasterises with resvg, loaded on demand so SVG-only runs never load the native module. Only
 * system fonts are used; nothing is fetched from the network.
 */
async function svgToPng(svg: string, scale: number): Promise<Uint8Array> {
  const { Resvg } = await import('@resvg/resvg-js');
  const fonts = FALLBACK_FONTS[process.platform] ?? LINUX_FONTS;
  return new Resvg(svg, {
    fitTo: { mode: 'zoom', value: scale },
    font: {
      loadSystemFonts: true,
      defaultFontFamily: fonts.sans,
      sansSerifFamily: fonts.sans,
      monospaceFamily: fonts.mono,
    },
  })
    .render()
    .asPng();
}

function choice<T extends string>(
  name: string,
  value: string | undefined,
  allowed: readonly T[],
  fallback: T,
): T {
  if (value === undefined) return fallback;
  const found = allowed.find((a) => a === value);
  if (found) return found;
  throw new CliError(`--${name} must be one of ${allowed.join(', ')}; got "${value}".`, EXIT.usage);
}

const PROVIDERS: readonly ProviderId[] = ['azure', 'aws', 'gcp'];

/** `aws:./icons` → { provider: 'aws', dir: './icons' }. Only the first colon splits, so Windows paths work. */
function parseIconPack(value: string): { provider: ProviderId; dir: string } {
  const colon = value.indexOf(':');
  const provider = value.slice(0, colon) as ProviderId;
  const dir = value.slice(colon + 1);
  if (colon < 0 || !PROVIDERS.includes(provider) || dir === '') {
    throw new CliError(
      `--icon-pack must look like <provider>:<folder> with provider ${PROVIDERS.join(', ')}; got "${value}".`,
      EXIT.usage,
    );
  }
  return { provider, dir };
}
