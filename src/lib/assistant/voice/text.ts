/**
 * Getting the model's Markdown ready to be spoken: formatting removed (so the voice doesn't read
 * out asterisks), and the streamed text cut into sentences as they complete, so speech can start
 * long before the answer is finished.
 */

/** Markdown to plain spoken text. */
export function speakable(markdown: string): string {
  return (
    markdown
      // code blocks aren't worth reading aloud
      .replace(/```[\s\S]*?(```|$)/g, ' ')
      .replace(/`([^`]*)`/g, '$1')
      // links and images: keep the words
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/https?:\/\/\S+/g, 'the link')
      .replace(/^\s{0,3}#{1,6}\s+/gm, '')
      .replace(/^\s*>\s?/gm, '')
      .replace(/^\s*(?:[-*+]|\d+[.)])\s+/gm, '')
      .replace(/(\*\*|__|\*|_|~~)(.+?)\1/g, '$2')
      .replace(/[*_~#|]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

/**
 * Collects streamed text and hands out whole sentences (or list items and paragraphs) as soon as
 * they end. `flush()` returns whatever is left once the stream is done.
 */
export class SentenceSplitter {
  private buffer = '';

  push(delta: string): string[] {
    this.buffer += delta;
    const out: string[] = [];
    for (;;) {
      const end = this.findEnd();
      if (end < 0) break;
      const sentence = this.buffer.slice(0, end).trim();
      this.buffer = this.buffer.slice(end);
      if (sentence) out.push(sentence);
    }
    return out;
  }

  flush(): string[] {
    const rest = this.buffer.trim();
    this.buffer = '';
    return rest ? [rest] : [];
  }

  /** Index just past the first complete sentence in the buffer, or -1. */
  private findEnd(): number {
    const text = this.buffer;
    // a line break ends a paragraph or list item
    const newline = text.indexOf('\n');
    // sentence punctuation followed by a space; not inside numbers ("2.5") or common abbreviations
    const match = /[.!?…]["')\]]?\s/.exec(text);
    let end = -1;
    if (match) {
      const before = text.slice(0, match.index + 1);
      if (!/\b(e\.g|i\.e|etc|vs|Mr|Ms|Dr|St)\.$/i.test(before)) end = match.index + match[0].length;
    }
    if (newline >= 0 && (end < 0 || newline < end)) end = newline + 1;
    // very long runs without punctuation: break at a comma so speech isn't held back
    if (end < 0 && text.length > 220) {
      const comma = text.lastIndexOf(', ', 200);
      if (comma > 60) end = comma + 2;
    }
    return end;
  }
}
