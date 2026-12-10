/**
 * Text to speech with the browser's built-in voices (the Web Speech API), sentence by sentence as
 * the answer streams in, with the character's mouth following each spoken word.
 *
 * Voices marked `localService` speak on the device. Others ("Google US English", Edge's "Online
 * (Natural)" voices) send the text to the browser maker's speech service, so they're used only
 * when the visitor picks one; by default only on-device voices are chosen.
 */
import { lipSync, wordDuration } from './visemes';

export interface VoiceOption {
  id: string;
  name: string;
  lang: string;
  /** Speaks on the device; otherwise the text goes to an online speech service. */
  local: boolean;
}

export function synthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
}

/** English voices first, on-device before online, more natural-sounding ones first. */
export function listVoices(): VoiceOption[] {
  if (!synthesisSupported()) return [];
  const rank = (v: SpeechSynthesisVoice) =>
    (v.lang.toLowerCase().startsWith('en') ? 0 : 4) + (v.localService ? 0 : 2) + (/natural|neural|premium|enhanced/i.test(v.name) ? 0 : 1);
  return speechSynthesis
    .getVoices()
    .slice()
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
    .map((v) => ({ id: v.voiceURI, name: v.name, lang: v.lang, local: v.localService }));
}

/** Calls `onChange` when the browser's voice list arrives or changes (it loads asynchronously). */
export function watchVoices(onChange: () => void): () => void {
  if (!synthesisSupported()) return () => {};
  speechSynthesis.addEventListener('voiceschanged', onChange);
  return () => speechSynthesis.removeEventListener('voiceschanged', onChange);
}

/** The voice to use when the visitor hasn't chosen: the best on-device English voice, if any. */
export function defaultVoice(voices: VoiceOption[]): VoiceOption | null {
  return voices.find((v) => v.local && v.lang.toLowerCase().startsWith('en')) ?? voices.find((v) => v.local) ?? null;
}

export class Speaker {
  /** Utterances spoken or waiting (kept referenced: some browsers drop events of collected ones). */
  private queue: SpeechSynthesisUtterance[] = [];
  private voice: SpeechSynthesisVoice | null = null;
  private fallbackTimer = 0;
  rate = 1;
  /** Called when speech starts or stops. */
  onChange: (speaking: boolean) => void = () => {};

  get speaking(): boolean {
    return this.queue.length > 0;
  }

  setVoice(id: string | null) {
    this.voice = id ? (speechSynthesis.getVoices().find((v) => v.voiceURI === id) ?? null) : null;
  }

  /** Queues a sentence (plain text). */
  say(text: string) {
    if (!synthesisSupported() || !this.voice || !text.trim()) return;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = this.voice;
    utterance.lang = this.voice.lang;
    utterance.rate = this.rate;
    let boundaries = false;
    utterance.onstart = () => {
      // voices that send no word boundaries get an estimated timeline instead
      window.clearTimeout(this.fallbackTimer);
      this.fallbackTimer = window.setTimeout(() => {
        if (!boundaries) {
          lipSync.stream(`${text} `, this.rate);
          lipSync.endStream(this.rate);
        }
      }, 300);
    };
    utterance.onboundary = (event) => {
      if (event.name !== 'word') return;
      boundaries = true;
      const rest = text.slice(event.charIndex);
      const word = event.charLength ? rest.slice(0, event.charLength) : (/^\S+/.exec(rest)?.[0] ?? '');
      lipSync.word(word, performance.now(), wordDuration(word, this.rate));
    };
    const finish = () => {
      this.queue = this.queue.filter((u) => u !== utterance);
      if (this.queue.length === 0) {
        window.clearTimeout(this.fallbackTimer);
        this.onChange(false);
      }
    };
    utterance.onend = finish;
    utterance.onerror = finish;
    const wasSpeaking = this.speaking;
    this.queue.push(utterance);
    // Chrome can be left paused by an earlier cancel
    if (!wasSpeaking) speechSynthesis.resume();
    speechSynthesis.speak(utterance);
    if (!wasSpeaking) this.onChange(true);
  }

  /** Stops speaking at once and drops anything queued. */
  cancel() {
    const was = this.speaking;
    this.queue = [];
    window.clearTimeout(this.fallbackTimer);
    if (synthesisSupported()) speechSynthesis.cancel();
    lipSync.stop();
    if (was) this.onChange(false);
  }
}
