import { HighlightStyle, StreamLanguage, syntaxHighlighting } from '@codemirror/language';
import { tags } from '@lezer/highlight';

const KEYWORDS =
  /^(?:flowchart|graph|subgraph|end|direction|classDef|class|style|linkStyle|click)\b/;
const DIRECTIONS = /^(?:TB|TD|BT|LR|RL)\b/;
const ARROW = /^(?:<|[xo](?=--|==|-\.))?(?:--+|==+|-\.+-?|~~~+)(?:>|[xo](?=\s))?/;

interface State {
  /** The bracket or bar that ends the label being read. */
  close: string | undefined;
}

/** Colours for reading only. Mermaid itself decides what is valid, through the parser package. */
const mermaid = StreamLanguage.define<State>({
  name: 'mermaid',
  startState: () => ({ close: undefined }),
  token(stream, state) {
    // A label never spans lines in the forms coloured here, so a stray bracket cannot leak.
    if (stream.sol()) state.close = undefined;
    if (state.close) {
      if (stream.eat(state.close)) {
        state.close = undefined;
        return 'bracket';
      }
      stream.next();
      while (!stream.eol() && stream.peek() !== state.close) stream.next();
      return 'string';
    }
    if (stream.eatSpace()) return null;
    if (stream.match('%%')) {
      stream.skipToEnd();
      return 'comment';
    }
    if (stream.match(ARROW)) return 'operator';
    if (stream.match(KEYWORDS)) return 'keyword';
    if (stream.match(DIRECTIONS)) return 'atom';
    const open = stream.match(/^(?:\[+[(/\\]?|\(+\[?|\{+|\|)/) as RegExpMatchArray | null;
    if (open) {
      const last = open[0].at(-1)!;
      state.close =
        { '[': ']', '(': ')', '{': '}', '|': '|', '/': '/', '\\': '\\' }[last] ?? undefined;
      return 'bracket';
    }
    if (stream.match(/^[\p{L}\p{N}_-]+/u)) return 'variableName';
    stream.next();
    return 'bracket';
  },
});

const style = HighlightStyle.define([
  { tag: tags.keyword, color: 'var(--accent)' },
  { tag: tags.atom, color: 'var(--accent)' },
  { tag: tags.comment, color: 'var(--muted)', fontStyle: 'italic' },
  { tag: [tags.operator, tags.bracket], color: 'var(--muted)' },
  { tag: tags.string, color: 'var(--ink)', fontWeight: '600' },
  { tag: tags.variableName, color: 'var(--muted)' },
]);

export const mermaidLanguage = [mermaid, syntaxHighlighting(style)];
