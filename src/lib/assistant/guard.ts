/**
 * The last line of defence for what Averon AI must never say. The model gets the facts and their
 * guidance (knowledge/documents.ts), but a small model can still make things up, so every sentence
 * that breaks a rule below is taken out of the answer before it's shown, spoken, or kept in the
 * history the model sees next; store.ts then adds the true version.
 *
 * - Off-limits networks. The site lists no LinkedIn or Twitter (X) for Averon, yet asked how to
 *   reach Averon, the 0.5B model added accounts on both.
 * - Other makers' AI products credited to Averon. Asked "what is ChatGPT?", the model said Averon
 *   created it, then said the same of DeepSeek. (A product credited to the wrong company, such as
 *   "Claude from OpenAI", is corrected in place instead.)
 * - The model's own instructions repeated as the answer, which the 0.5B model does.
 */

/** Networks where the site lists no account for Averon: whatever the model says about them is made up. */
const OFF_LIMITS: readonly RegExp[] = [
  /\blinked-?in\b/i, // LinkedIn, linkedin.com; not "linked in the footer"
  /twitter|tweet/i,
  /\bx\.com\b/i,
  /\b(?:on|at|via) X\b/, // "follow Averon on X"
];

export interface AiProduct {
  name: string;
  /** What it is, to go before "made by": "a chatbot". */
  kind: string;
  /** The company, as answers name it. */
  company: string;
  /** Who makes it, in full. */
  maker: string;
  pattern: RegExp;
}

/**
 * Well-known AI products and who makes them. Averon made none of them. The knowledge base lists them
 * too (worded without "AI" or "Averon", so only questions naming a product retrieve the list).
 */
export const AI_PRODUCTS: readonly AiProduct[] = [
  { name: 'ChatGPT', kind: 'a chatbot', company: 'OpenAI', maker: 'OpenAI', pattern: /\bchat\s?gpt\b/i },
  { name: 'GPT', kind: 'a family of language models', company: 'OpenAI', maker: 'OpenAI', pattern: /\bgpt(?:-[\w.]+)?\b/i },
  { name: 'Claude', kind: 'a family of language models and an assistant', company: 'Anthropic', maker: 'Anthropic', pattern: /\bclaude\b/i },
  { name: 'Gemini', kind: 'a family of language models and an assistant', company: 'Google', maker: 'Google', pattern: /\b(?:gemini|bard)\b/i },
  { name: 'DeepSeek', kind: 'a family of language models and a chatbot', company: 'DeepSeek', maker: 'DeepSeek, a company in Hangzhou, China', pattern: /\bdeep\s?seek\b/i },
  { name: 'Llama', kind: 'a family of open-weight language models', company: 'Meta', maker: 'Meta', pattern: /\bllama\b/i },
  { name: 'Qwen', kind: 'a family of open-weight language models', company: 'Alibaba', maker: "Alibaba Cloud's Qwen team", pattern: /\bqwen/i },
  { name: 'Mistral', kind: 'a family of language models', company: 'Mistral', maker: 'the French company Mistral', pattern: /\bmistral\b/i },
  { name: 'Copilot', kind: 'an assistant', company: 'Microsoft', maker: 'Microsoft (GitHub Copilot, for code, comes from GitHub, part of Microsoft)', pattern: /\bcopilot\b/i },
  { name: 'Grok', kind: 'a chatbot', company: 'xAI', maker: 'xAI', pattern: /\bgrok\b/i },
];

const COMPANIES = [...new Set(AI_PRODUCTS.map((p) => p.company))];
const ANY_PRODUCT = AI_PRODUCTS.map((p) => p.pattern.source).join('|');
/**
 * A product credited to another company: "Claude from OpenAI", "OpenAI's Claude", "ChatGPT is a
 * chatbot made by Anthropic". The words between a name and "made by" never include another product's
 * name, so "ChatGPT is made by OpenAI and Claude is made by Anthropic" stays as it is.
 */
const WRONG_MAKER = AI_PRODUCTS.map((product) => {
  const others = COMPANIES.filter((c) => c !== product.company).join('|');
  const link = `,?\\s+\\(?(?:from|by)\\s+|(?:(?!${ANY_PRODUCT})[^.\\n]){0,80}?\\b(?:made|created|developed|built|released|trained|owned)\\s+by\\s+`;
  return {
    product,
    after: new RegExp(`(${product.pattern.source})(${link})(?:${others})\\b`, 'gi'),
    before: new RegExp(`\\b(?:${others})(['’]s\\s+)(${product.pattern.source})`, 'gi'),
  };
});

/** The text with each product credited to its real maker ("Claude from OpenAI" → "Claude from Anthropic"). */
export function rightMakers(text: string): string {
  let out = text;
  for (const { product, after, before } of WRONG_MAKER) {
    out = out.replace(after, (_, name: string, link: string) => `${name}${link}${product.company}`).replace(before, (_, s: string, name: string) => `${product.company}${s}${name}`);
  }
  return out;
}

/**
 * The prompt's own labels (prompt.ts; config.ts GENERATION.stop) left at the end of an answer: a
 * model imitating the prompt starts a new "Question:" line, and the stop string only cuts in at the
 * colon, so the bare word can be left behind.
 */
const SCAFFOLDING_TAIL = /\n+\s*(?:Question|Guidance|Facts from Averon's portfolio)\s*:?\s*$/;

/** The true version of a sentence that credited a product to Averon. */
export function correction(product: AiProduct): string {
  return `${product.name} is ${product.kind} made by ${product.maker}, not by Averon.`;
}

const MADE = '(?:created|developed|built|made|designed|launched|founded|owned|trained|released|invented|produced)';
const BY_AVERON = new RegExp(`\\b${MADE}\\s+by\\s+(?:the\\s+)?Averon\\b`, 'i');
const BY_AVERON_AI = new RegExp(`\\b${MADE}\\s+by\\s+Averon AI\\b`, 'i');
/** Sentences about Averon's own work, where "made by Averon" is true. */
const AVERONS_OWN = /\bAveron AI\b|\bthis (?:assistant|chatbot|site|website|portfolio)\b/i;
/** "Averon built Claude apps" is about Averon's work, not a claim to Claude. */
const USES = '(?:[-\\w]|\\s+(?:APIs?|apps?|integrations?|assistants?|agents?|bots?|plugins?|models?)\\b)';
const CHECKS = AI_PRODUCTS.map((product) => ({
  product,
  // the product is the sentence's subject: "ChatGPT is an AI model created by Averon"
  subject: new RegExp(`^[\\W_]*(?:(?:the|an?)\\s+)?(?:${product.pattern.source})`, 'i'),
  // the product is what Averon made: "Averon created ChatGPT"
  object: new RegExp(`\\bAveron\\s+(?:has\\s+)?${MADE}\\s+(?:the\\s+)?(?:${product.pattern.source})(?!${USES})`, 'i'),
}));

/** The AI products a sentence wrongly says Averon made. */
function misattributed(sentence: string): AiProduct[] {
  const credited = BY_AVERON_AI.test(sentence) || (BY_AVERON.test(sentence) && !AVERONS_OWN.test(sentence));
  return CHECKS.filter((c) => (credited && c.subject.test(sentence)) || c.object.test(sentence)).map((c) => c.product);
}

function isOffLimits(sentence: string): boolean {
  return OFF_LIMITS.some((pattern) => pattern.test(sentence));
}

/**
 * The model's instructions (config.ts, the knowledge base's guidance) repeated as if they were the
 * answer, which the 0.5B model does: "…never that Averon created them", "say "concept designs"".
 */
const PROMPT_ECHO = /\bnever say\b|\bnever that Averon\b|\bsay\s+["“]|\bthe facts\b|\bfacts block\b|\bfacts from Averon|\bguidance\b/i;

const LIST_MARKER = /^\s*(?:[-*+]|\d+[.)])\s+/;
/** The space after a sentence: its . ! ? or …, then any closing quote, bracket or emphasis. */
const SENTENCE_BREAK = /(?<=[.!?…]["')\]*_]*)\s+/;

/** Whether a sentence (or list item) breaks a rule: for speech, which goes sentence by sentence. */
export function breaksRules(sentence: string): boolean {
  const text = sentence.replace(LIST_MARKER, '');
  return isOffLimits(text) || PROMPT_ECHO.test(text) || misattributed(text).length > 0;
}

export interface Guarded {
  /** The answer without the sentences that broke a rule. */
  text: string;
  /** A sentence about an off-limits network was taken out. */
  offLimits: boolean;
  /** The AI products that taken-out sentences credited to Averon. */
  misattributed: readonly AiProduct[];
}

/**
 * The answer without the sentences that break a rule, with products credited to their real makers
 * and no prompt label left at the end. The rest keeps its Markdown: a paragraph or list item loses
 * just the sentences that broke a rule, or goes whole when nothing else is left of it. Works on a
 * half-streamed answer too, and an answer with nothing to fix comes back unchanged.
 */
export function guard(markdown: string): Guarded {
  let offLimits = false;
  const products = new Set<AiProduct>();
  const lines: string[] = [];
  let changed = false;
  for (const line of markdown.split('\n')) {
    const marker = LIST_MARKER.exec(line)?.[0] ?? '';
    const sentences = line.slice(marker.length).split(SENTENCE_BREAK);
    const kept = sentences.filter((sentence) => {
      if (isOffLimits(sentence)) {
        offLimits = true;
        return false;
      }
      if (PROMPT_ECHO.test(sentence)) return false;
      const wrong = misattributed(sentence);
      for (const product of wrong) products.add(product);
      return wrong.length === 0;
    });
    if (kept.length === sentences.length) {
      lines.push(line);
      continue;
    }
    changed = true;
    if (kept.some((sentence) => sentence.trim())) lines.push(marker + kept.join(' '));
  }
  const text = changed ? lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() : markdown;
  return { text: rightMakers(text).replace(SCAFFOLDING_TAIL, ''), offLimits, misattributed: [...products] };
}
