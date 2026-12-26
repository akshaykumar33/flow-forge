import type { GraphModel } from '@flowforge/core';
import { glyphFor, GLYPHS, themes, type GlyphName } from '@flowforge/renderer';
import { isGeneralIcon, logoUrl } from '../logos';
import { useEditor } from '../store';
import { iconColour } from '../trace';
import { appearanceOf } from './appearance';

/** A diagram icon, for use in the interface. Takes the text colour. */
export function Glyph({ name, className }: { name: GlyphName; className?: string }) {
  const [soft, line] = GLYPHS[name];
  return (
    <svg
      aria-hidden
      viewBox="0 0 256 256"
      fill="currentColor"
      className={`size-4 shrink-0 ${className ?? ''}`}
    >
      <path d={soft} opacity={0.25} />
      <path d={line} />
    </svg>
  );
}

/** An icon from a file, in the text colour. */
export function MaskIcon({ file, className }: { file: string; className?: string }) {
  const mask = `url("${logoUrl(file)}") center / contain no-repeat`;
  return (
    <span
      aria-hidden
      className={`block shrink-0 bg-current ${className ?? ''}`}
      style={{ mask, WebkitMask: mask }}
    />
  );
}

/** The same icon, in the same colour, that a node has on the canvas. */
export function NodeGlyph({ node }: { node: GraphModel['nodes'][number] }) {
  const theme = useEditor((s) => s.theme);
  const model = useEditor((s) => s.model);
  const logo = useEditor((s) => s.logos[node.id]);
  if (!model) return null;
  if (logo && !isGeneralIcon(logo)) {
    // Dark logos get the same white tile as on the canvas.
    const tile = appearanceOf(theme) === 'dark' && logo.startsWith('brands/');
    return (
      <img
        src={logoUrl(logo)}
        alt=""
        className={`size-4 shrink-0 object-contain ${tile ? 'rounded-[3px] bg-white p-px' : ''}`}
      />
    );
  }
  return (
    <span className="contents" style={{ color: iconColour(model, node, themes[theme]) }}>
      {logo ? <MaskIcon file={logo} className="size-4" /> : <Glyph name={glyphFor(node)} />}
    </span>
  );
}
