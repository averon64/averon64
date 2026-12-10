/**
 * Lip-sync from text. Browsers' speech synthesis doesn't expose its audio, so mouth shapes come
 * from the words instead: each word is spelled out as visemes (the 15 Oculus/OVR mouth shapes that
 * avatar tools such as Ready Player Me use) and played over the time the word is spoken. The
 * timing comes from the speech engine's word-boundary events when it sends them, or from a
 * speaking-rate estimate when it doesn't (or when the voice is muted and the answer is "spoken"
 * silently as it streams in).
 */

export const VISEMES = ['sil', 'PP', 'FF', 'TH', 'DD', 'kk', 'CH', 'SS', 'nn', 'RR', 'aa', 'E', 'I', 'O', 'U'] as const;
export type Viseme = (typeof VISEMES)[number];

/** How long each kind of sound holds its shape, relative to an average one. */
const WEIGHT: Record<Viseme, number> = {
  sil: 1, PP: 0.8, FF: 0.9, TH: 0.9, DD: 0.7, kk: 0.8, CH: 1, SS: 1, nn: 0.7, RR: 0.8, aa: 1.45, E: 1.3, I: 1.2, O: 1.45, U: 1.3,
};

/** Letter groups to visemes, longest first. */
const RULES: readonly [string, Viseme[]][] = [
  ['tch', ['CH']], ['th', ['TH']], ['ch', ['CH']], ['sh', ['CH']], ['ph', ['FF']], ['ck', ['kk']], ['qu', ['kk', 'U']], ['ng', ['nn']],
  ['oo', ['U']], ['ee', ['I']], ['ea', ['I']], ['ou', ['O']], ['ow', ['O']], ['ai', ['E']], ['ay', ['E']], ['oa', ['O']], ['au', ['O']],
  ['aw', ['O']], ['ie', ['I']], ['ei', ['E']], ['oi', ['O', 'I']], ['oy', ['O', 'I']],
  ['a', ['aa']], ['e', ['E']], ['i', ['I']], ['o', ['O']], ['u', ['U']], ['y', ['I']],
  ['b', ['PP']], ['m', ['PP']], ['p', ['PP']], ['f', ['FF']], ['v', ['FF']], ['t', ['DD']], ['d', ['DD']], ['n', ['nn']], ['l', ['nn']],
  ['k', ['kk']], ['g', ['kk']], ['q', ['kk']], ['c', ['kk']], ['x', ['kk', 'SS']], ['s', ['SS']], ['z', ['SS']], ['j', ['CH']],
  ['r', ['RR']], ['w', ['U']], ['h', []],
];

/** The visemes of one word, in order. */
export function wordVisemes(word: string): Viseme[] {
  let w = word.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
  if (!w) return [];
  // a silent final e ("make", "site")
  if (w.length > 3 && w.endsWith('e') && !/[aeiouy]e$/.test(w)) w = w.slice(0, -1);
  const out: Viseme[] = [];
  let i = 0;
  while (i < w.length) {
    const ch = w[i];
    if (/\d/.test(ch)) {
      out.push('DD', 'E');
      i++;
      continue;
    }
    // soft c and g before e, i, y
    if ((ch === 'c' || ch === 'g') && /[eiy]/.test(w[i + 1] ?? '')) {
      out.push(ch === 'c' ? 'SS' : 'CH');
      i++;
      continue;
    }
    const rule = RULES.find(([letters]) => w.startsWith(letters, i));
    if (rule) {
      // doubled consonants are one sound ("ll", "ss")
      if (!(rule[0].length === 1 && w[i - 1] === ch && !/[aeiou]/.test(ch))) out.push(...rule[1]);
      i += rule[0].length;
    } else {
      i++;
    }
  }
  return out;
}

/** Milliseconds a word takes at an average speaking rate (about 165 words a minute at rate 1). */
export function wordDuration(word: string, rate = 1): number {
  const visemes = wordVisemes(word);
  const units = visemes.reduce((s, v) => s + WEIGHT[v], 0);
  return Math.max(120, units * 68) / rate;
}

interface Key {
  viseme: Viseme;
  start: number;
  end: number;
}

/**
 * A timeline of mouth shapes, sampled by the character every frame. Words are scheduled as speech
 * reaches them; the mouth rests when the timeline runs out.
 */
export class LipSync {
  private keys: Key[] = [];
  /** When the next streamed word may start (performance.now() time). */
  private cursor = 0;
  private pending = '';

  /** Plays a word starting `at`, over `duration` ms (estimated if not given). */
  word(text: string, at = performance.now(), duration = wordDuration(text)) {
    const visemes = wordVisemes(text);
    // a new word cuts off whatever was still scheduled after it starts
    this.keys = this.keys.filter((k) => k.start < at);
    for (const k of this.keys) if (k.end > at) k.end = at;
    if (visemes.length === 0) return;
    const units = visemes.reduce((s, v) => s + WEIGHT[v], 0);
    // leave a short gap between words, as in speech
    const span = duration * 0.88;
    let t = at;
    for (const viseme of visemes) {
      const d = (span * WEIGHT[viseme]) / units;
      this.keys.push({ viseme, start: t, end: t + d });
      t += d;
    }
    this.cursor = Math.max(this.cursor, at + duration);
    this.prune(at);
  }

  /**
   * Speaks streamed text silently at a natural pace (for a muted voice), keeping up when the text
   * arrives faster than it could be spoken.
   */
  stream(delta: string, rate = 1) {
    this.pending += delta;
    const parts = this.pending.split(/(\s+)/);
    // the last part may be an unfinished word
    this.pending = parts.pop() ?? '';
    const now = performance.now();
    let at = Math.max(now, this.cursor);
    for (const part of parts) {
      if (!part.trim()) {
        if (/[.!?,;:\n]/.test(part)) at += 120;
        continue;
      }
      // more than two seconds behind the text: speed up
      const lag = at - now;
      const speed = lag > 2000 ? Math.min(3, 1 + (lag - 2000) / 1500) : 1;
      const duration = wordDuration(part, rate * speed);
      this.word(part, at, duration);
      at += duration + (/[.!?]$/.test(part) ? 220 : /[,;:]$/.test(part) ? 120 : 0);
      this.cursor = at;
    }
  }

  /** Speaks whatever streamed text is still held back (the last word). */
  endStream(rate = 1) {
    if (this.pending.trim()) this.stream(' ', rate);
    this.pending = '';
  }

  /** Closes the mouth now and forgets everything scheduled. */
  stop() {
    this.keys = [];
    this.pending = '';
    this.cursor = 0;
  }

  /** Something is scheduled from now on. */
  busy(now = performance.now()): boolean {
    return this.keys.length > 0 && this.keys[this.keys.length - 1].end > now;
  }

  /** The viseme to show at `now`, and how far into it we are (0..1); `sil` when resting. */
  sample(now = performance.now()): { viseme: Viseme; progress: number } {
    for (const k of this.keys) {
      if (now >= k.start && now < k.end) return { viseme: k.viseme, progress: (now - k.start) / (k.end - k.start) };
    }
    return { viseme: 'sil', progress: 0 };
  }

  private prune(now: number) {
    if (this.keys.length > 400) this.keys = this.keys.filter((k) => k.end > now - 500);
  }
}

/** The page's one lip-sync timeline, shared by the voice and the character. */
export const lipSync = new LipSync();
