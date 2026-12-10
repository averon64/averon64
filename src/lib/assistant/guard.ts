/**
 * The last line of defence for what Averon AI must never say. The model gets the facts and their
 * guidance (knowledge/documents.ts), but a small model can still make things up: asked how to
 * reach Averon, the 0.5B model added LinkedIn and Twitter accounts that don't exist. So every
 * sentence about an off-limits topic is taken out of the answer before it's shown, spoken, or kept
 * in the history the model sees next (store.ts).
 */

/**
 * Off-limits topics: networks where the site lists no account for Averon, so whatever the model
 * says about them is made up. Each pattern is tested against one sentence at a time.
 */
const OFF_LIMITS: readonly RegExp[] = [
  /\blinked-?in\b/i, // LinkedIn, linkedin.com; not "linked in the footer"
  /twitter|tweet/i,
  /\bx\.com\b/i,
  /\b(?:on|at|via) X\b/, // "follow Averon on X"
];

/** Whether a sentence touches an off-limits topic. */
export function isOffLimits(sentence: string): boolean {
  return OFF_LIMITS.some((pattern) => pattern.test(sentence));
}

const LIST_MARKER = /^\s*(?:[-*+]|\d+[.)])\s+/;
/** The space after a sentence: its . ! ? or …, then any closing quote, bracket or emphasis. */
const SENTENCE_BREAK = /(?<=[.!?…]["')\]*_]*)\s+/;

/**
 * The answer without its off-limits sentences. The rest keeps its Markdown: a paragraph or list
 * item loses just those sentences, or goes whole when nothing else is left of it. Works on a
 * half-streamed answer too, and an answer with nothing off-limits comes back unchanged.
 */
export function withoutOffLimits(markdown: string): { text: string; removed: boolean } {
  let removed = false;
  const lines: string[] = [];
  for (const line of markdown.split('\n')) {
    const marker = LIST_MARKER.exec(line)?.[0] ?? '';
    const sentences = line.slice(marker.length).split(SENTENCE_BREAK);
    const kept = sentences.filter((sentence) => !isOffLimits(sentence));
    if (kept.length === sentences.length) {
      lines.push(line);
      continue;
    }
    removed = true;
    if (kept.some((sentence) => sentence.trim())) lines.push(marker + kept.join(' '));
  }
  if (!removed) return { text: markdown, removed };
  return { text: lines.join('\n').replace(/\n{3,}/g, '\n\n').trim(), removed };
}
