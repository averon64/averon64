/**
 * Finds the knowledge entries that answer a question, so the model gets the right facts in its
 * prompt. A plain BM25 keyword ranking is enough for a few dozen short entries and runs in well
 * under a millisecond, so there's no embedding model to download.
 *
 * Words are folded before matching: lower case, accents dropped, spelling variants unified
 * ("Next.js", "next js" → nextjs), and simple suffixes trimmed ("skills" → skill). A few related
 * words are added at a lower weight ("mobile" also looks for iOS and Android). Questions that lean
 * on the previous one ("tell me more about that") borrow its words too.
 */
import { KNOWLEDGE, type KnowledgeEntry } from './documents';

export interface Hit {
  entry: KnowledgeEntry;
  score: number;
}

export interface RetrievalResult {
  hits: Hit[];
  /** The folded terms the question was matched on, with their weights. */
  terms: Record<string, number>;
  /** The question was read as a follow-up and borrowed the previous question's terms. */
  followUp: boolean;
}

export interface IndexStats {
  entries: number;
  terms: number;
  ms: number;
}

/** BM25's term-frequency saturation and length normalisation. */
const K1 = 1.2;
const B = 0.75;
/** How much a match in an entry's title or keywords counts, against one in its text. */
const TITLE_BOOST = 2;
const KEYWORD_BOOST = 2;
/** Weight of related words, and of the previous question's words in a follow-up. */
const RELATED_WEIGHT = 0.4;
const FOLLOW_UP_WEIGHT = 0.5;
/** At most this many entries per question; weaker ones must score this share of the best. */
const MAX_HITS = 3;
const MIN_RELATIVE = 0.35;
/** Below this, nothing really matched (small talk, or a topic the site doesn't cover). */
const MIN_SCORE = 1.2;

const STOPWORDS = new Set(
  (
    'a an the and or but if then than so of to in on at by for from with about into over as is are was were be been being am do does did done ' +
    'have has had having i me my mine we us our you your yours he him his she her it its they them their this that these those there here ' +
    'what which whom whose when where why how can could would should will shall may might must just also too very really please ' +
    'tell show give know let get got any some all each more most much many such own same other another not no yes ok okay hi hello hey ' +
    'thanks thank like want wants need needs use used uses using one ones thing things something anything way ' +
    // request verbs: they say what to do, not what it's about ("write a haiku about space")
    'write writes wrote written say says said explain describe summarize summarise name names'
  ).split(' '),
);

/** Words that mark a question leaning on the one before it. */
const ANAPHORA = /\b(it|its|that|this|those|these|them|they|their|there|more|else|also|another|other|same|again|example|examples|elaborate|details?|which one|what about|how about)\b|^\s*and\b/;

/** Spellings folded into one form before splitting into words. */
const PHRASES: readonly [RegExp, string][] = [
  [/\bchat\s+gpt\b/g, ' chatgpt '],
  [/\bdeep\s+seek\b/g, ' deepseek '],
  [/\bnext\s*\.?\s*js\b/g, ' nextjs '],
  [/\bnode\s*\.?\s*js\b/g, ' nodejs '],
  [/\bthree\s*\.?\s*js\b/g, ' threejs '],
  [/\breact\s+native\b/g, ' react-native '],
  [/\bfull[\s-]*stack\b/g, ' full-stack '],
  [/\bfront[\s-]*end\b/g, ' front-end '],
  [/\bback[\s-]*end\b/g, ' back-end '],
  [/\bcross[\s-]*platform\b/g, ' cross-platform '],
  [/\bmachine\s+learning\b/g, ' ml machine learning '],
  [/\bscikit[\s-]*learn\b/g, ' scikit-learn '],
  [/\bfine[\s-]*tun(e|ing|ed)\b/g, ' fine-tuning '],
  [/\bweb\s*gl\b/g, ' webgl '],
  [/\bweb\s*gpu\b/g, ' webgpu '],
  [/\bweb\s*llm\b/g, ' webllm '],
  [/\bvs\s*code\b/g, ' vscode '],
  [/\be-?mail\b/g, ' email '],
  [/\bc\+\+/g, ' cpp '],
  [/\bc#/g, ' csharp '],
  [/\b3\s*-?\s*d\b/g, ' 3d '],
  [/\bget in touch\b/g, ' contact '],
  [/\breach out\b/g, ' contact '],
  [/\bwork history\b/g, ' experience history '],
  [/\bwork(ed)? (for|at)\b/g, ' employer '],
];

/** Single words folded into the form the entries use. */
const SYNONYMS: Record<string, string> = {
  javascript: 'javascript',
  js: 'javascript',
  ts: 'typescript',
  py: 'python',
  tf: 'tensorflow',
  postgres: 'postgresql',
  mongo: 'mongodb',
  cv: 'resume',
  hiring: 'hire',
  hired: 'hire',
  emails: 'email',
  phone: 'mobile',
  smartphone: 'mobile',
  iphone: 'ios',
  ipad: 'ios',
  website: 'site',
  webpage: 'site',
  page: 'site',
  built: 'build',
  made: 'build',
  make: 'build',
  create: 'build',
  created: 'build',
  develop: 'build',
  developed: 'build',
  job: 'role',
  jobs: 'role',
  company: 'employer',
  companies: 'employer',
  career: 'experience',
  llms: 'llm',
  // gpt and chatgpt stay themselves: folded into "llm" they matched only Averon's own AI entries,
  // and the model then said Averon made ChatGPT
  bot: 'chatbot',
  robot: 'character',
  avatar: 'character',
};

/** Related words added at a lower weight. */
const RELATED: Record<string, readonly string[]> = {
  mobile: ['ios', 'android', 'flutter', 'app'],
  app: ['mobile'],
  contact: ['email', 'reach'],
  email: ['contact'],
  hire: ['contact', 'collaborate', 'freelance'],
  freelance: ['contact', 'hire'],
  employer: ['experience', 'history'],
  experience: ['history', 'role'],
  resume: ['experience'],
  ai: ['llm', 'machine'],
  llm: ['ai', 'model'],
  chatbot: ['assistant', 'llm'],
  ml: ['machine', 'learning'],
  'front-end': ['react', 'web'],
  'back-end': ['nodejs', 'database'],
  stack: ['technology', 'skill'],
  tech: ['technology', 'skill'],
  site: ['portfolio'],
  portfolio: ['site', 'project'],
  build: ['project'],
  project: ['live', 'product', 'contributed'],
  privacy: ['data'],
  '3d': ['threejs', 'webgl'],
  animation: ['gsap', 'motion'],
  deploy: ['cloud', 'hosting'],
};

/** Lower case, accents and apostrophes dropped ("Averon's" → averon), spellings folded. */
function fold(text: string): string {
  let s = ` ${text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()} `;
  s = s.replace(/['’]s\b/g, '').replace(/['’]/g, '');
  for (const [pattern, replacement] of PHRASES) s = s.replace(pattern, replacement);
  return s;
}

/** Trims common English suffixes, keeping at least three letters of stem. */
export function stem(word: string): string {
  if (word.length <= 3 || /\d/.test(word)) return word;
  if (word.endsWith('ies') && word.length > 4) return `${word.slice(0, -3)}y`;
  if (word.endsWith('ing') && word.length > 5) return word.slice(0, -3);
  if (word.endsWith('ed') && word.length > 4 && !word.endsWith('eed')) return word.slice(0, -2);
  if (word.endsWith('es') && /(ss|x|z|ch|sh)es$/.test(word)) return word.slice(0, -2);
  if (word.endsWith('s') && !/(ss|us|is)$/.test(word)) return word.slice(0, -1);
  return word;
}

/** The terms of a piece of text, in order, repeated as often as they occur. */
export function terms(text: string): string[] {
  const out: string[] = [];
  for (const raw of fold(text).split(/[^a-z0-9+#-]+/)) {
    const word = raw.replace(/^-+|-+$/g, '');
    if (word.length < 2 || STOPWORDS.has(word)) continue;
    const folded = SYNONYMS[word] ?? word;
    out.push(stem(folded));
    // "full-stack" also matches "stack"
    if (folded.includes('-')) for (const part of folded.split('-')) if (part.length > 2 && !STOPWORDS.has(part)) out.push(stem(part));
  }
  return out;
}

interface IndexedEntry {
  entry: KnowledgeEntry;
  tf: Map<string, number>;
  length: number;
}

interface Index {
  entries: IndexedEntry[];
  df: Map<string, number>;
  avgLength: number;
  stats: IndexStats;
}

let index: Index | null = null;

/** Builds the index (once); safe to call again. Returns how big it is and how long it took. */
export function buildIndex(): IndexStats {
  if (index) return index.stats;
  const start = performance.now();
  const df = new Map<string, number>();
  const entries = KNOWLEDGE.map((entry) => {
    const tf = new Map<string, number>();
    const add = (list: string[], weight: number) => {
      for (const t of list) tf.set(t, (tf.get(t) ?? 0) + weight);
    };
    add(terms(entry.text), 1);
    add(terms(entry.title), TITLE_BOOST);
    add(terms(entry.keywords.join(' ')), KEYWORD_BOOST);
    for (const t of tf.keys()) df.set(t, (df.get(t) ?? 0) + 1);
    let length = 0;
    for (const n of tf.values()) length += n;
    return { entry, tf, length };
  });
  const avgLength = entries.reduce((s, e) => s + e.length, 0) / entries.length;
  index = { entries, df, avgLength, stats: { entries: entries.length, terms: df.size, ms: performance.now() - start } };
  return index.stats;
}

/** Edit distance counting a swap of neighbours as one edit; gives up (returns max + 1) past `max`. */
export function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let d = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, prev2[j - 2] + 1);
      row.push(d);
      best = Math.min(best, d);
    }
    if (best > max) return max + 1;
    prev2 = prev;
    prev = row;
  }
  return prev[b.length];
}

/** Misspelling allowance: none for short words, one slip for medium ones, two for long ones. */
const TYPO_WEIGHT = 0.8;
function allowedEdits(word: string): number {
  return word.length < 5 ? 0 : word.length < 8 ? 1 : 2;
}

/**
 * The known term a misspelt word most likely meant ("experiece" → experience), or null. Only for
 * words the knowledge base doesn't contain, and only close matches sharing the first letter.
 */
function correct(word: string, vocabulary: Iterable<string>): string | null {
  const max = allowedEdits(word);
  if (max === 0) return null;
  let best: string | null = null;
  let bestDistance = max + 1;
  for (const known of vocabulary) {
    if (known[0] !== word[0] || known.length < 4) continue;
    const d = editDistance(word, known, max);
    if (d < bestDistance) {
      best = known;
      bestDistance = d;
    }
  }
  return best;
}

/**
 * The entries that best answer `question`, strongest first (possibly none). `previous` is what
 * the visitor asked before, most recent first; it's used when the question reads as a follow-up.
 */
export function retrieve(question: string, previous: readonly string[] = []): RetrievalResult {
  buildIndex();
  const { entries, df, avgLength } = index!;
  const n = entries.length;

  // misspelt words count, a little less, as the known word they're closest to
  const typed = terms(question);
  const own = typed.map((t) => (df.has(t) ? t : (correct(t, df.keys()) ?? t)));
  const query = new Map<string, number>();
  own.forEach((t, i) => query.set(t, Math.max(query.get(t) ?? 0, t === typed[i] ? 1 : TYPO_WEIGHT)));
  for (const t of own) {
    const related = RELATED[t];
    if (related) for (const r of related) if (!query.has(stem(r))) query.set(stem(r), RELATED_WEIGHT);
  }

  // "Tell me more about that" and "why?" lean on the previous question; "What jobs has Averon
  // had?" is short but complete, and borrowing the last question's words would muddle it. With no
  // words of its own, a follow-up is entirely about the previous question.
  const topical = own.filter((t) => t !== 'averon');
  const followUp = previous.length > 0 && (topical.length === 0 || ANAPHORA.test(fold(question)));
  if (followUp) {
    const weight = own.length === 0 ? 1 : FOLLOW_UP_WEIGHT;
    for (const t of terms(previous[0])) if (!query.has(t)) query.set(t, weight);
  }

  const scored: Hit[] = [];
  for (const { entry, tf, length } of entries) {
    let score = 0;
    for (const [t, weight] of query) {
      const f = tf.get(t);
      if (!f) continue;
      const d = df.get(t) ?? 0;
      const idf = Math.log(1 + (n - d + 0.5) / (d + 0.5));
      score += weight * idf * ((f * (K1 + 1)) / (f + K1 * (1 - B + (B * length) / avgLength)));
    }
    if (score > 0) scored.push({ entry, score });
  }
  scored.sort((a, b) => b.score - a.score);
  const best = scored[0]?.score ?? 0;
  let hits = best < MIN_SCORE ? [] : scored.filter((h) => h.score >= best * MIN_RELATIVE).slice(0, MAX_HITS);
  // Every entry mentions Averon, so the name alone ranks nothing; "Tell me about Averon" gets the introduction
  if (hits.length === 0 && query.has('averon')) {
    const intro = entries.find((e) => e.entry.id === 'intro');
    if (intro) hits = [{ entry: intro.entry, score: 0 }];
  }
  return { hits, terms: Object.fromEntries(query), followUp };
}
