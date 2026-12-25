import type { GraphModel } from '@flowforge/core';
import { glyphFor, GLYPHS, themes, type GlyphName } from '@flowforge/renderer';
import { useEditor } from '../store';
import { iconColour } from '../trace';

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

/** The same icon, in the same colour, that a node has on the canvas. */
export function NodeGlyph({ node }: { node: GraphModel['nodes'][number] }) {
  const theme = useEditor((s) => s.theme);
  const model = useEditor((s) => s.model);
  if (!model) return null;
  return (
    <span className="contents" style={{ color: iconColour(model, node, themes[theme]) }}>
      <Glyph name={glyphFor(node)} />
    </span>
  );
}
