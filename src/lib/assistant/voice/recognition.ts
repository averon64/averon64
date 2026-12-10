/**
 * Speech to text with the browser's own speech recognition (the Web Speech API).
 *
 * Where the audio goes depends on the browser: Chrome and Edge normally send it to their makers'
 * speech services (Google, Microsoft), Safari to Apple's or its on-device recogniser. Newer Chrome
 * can recognise on the device instead (`processLocally`), which is used whenever it's ready. The
 * page says which applies before the microphone is first used.
 */

interface Alternative {
  transcript: string;
}
interface Result {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: Alternative;
}
interface ResultEvent extends Event {
  readonly resultIndex: number;
  readonly results: { readonly length: number; [index: number]: Result };
}
interface ErrorEvent extends Event {
  readonly error: string;
}
interface Recognition extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  processLocally?: boolean;
  onresult: ((event: ResultEvent) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
interface RecognitionClass {
  new (): Recognition;
  available?: (options: { langs: string[]; processLocally: boolean }) => Promise<string>;
}

function recognitionClass(): RecognitionClass | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function recognitionSupported(): boolean {
  return recognitionClass() !== null;
}

/** Whether this browser can recognise `lang` on the device, without sending audio anywhere. */
export async function onDeviceRecognition(lang: string): Promise<boolean> {
  const Recognition = recognitionClass();
  if (!Recognition?.available) return false;
  try {
    return (await Recognition.available({ langs: [lang], processLocally: true })) === 'available';
  } catch {
    return false;
  }
}

export type DictationError = 'not-allowed' | 'no-speech' | 'audio-capture' | 'network' | 'language' | 'unknown';

export interface DictationOptions {
  lang: string;
  /** Recognise on the device (only when onDeviceRecognition() said it can). */
  onDevice: boolean;
  onInterim(text: string): void;
  onFinal(text: string): void;
  onError(error: DictationError): void;
  /** Always called last, whatever happened. */
  onEnd(): void;
}

export interface Dictation {
  /** Stop listening and keep what was heard. */
  stop(): void;
  /** Stop listening and drop it. */
  abort(): void;
}

/** Listens for one utterance. */
export function startDictation(options: DictationOptions): Dictation | null {
  const Recognition = recognitionClass();
  if (!Recognition) return null;
  const recognition = new Recognition();
  recognition.lang = options.lang;
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;
  if (options.onDevice) recognition.processLocally = true;

  let finalText = '';
  recognition.onresult = (event) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i];
      if (result.isFinal) finalText += result[0].transcript;
      else interim += result[0].transcript;
    }
    options.onInterim((finalText + interim).trim());
  };
  recognition.onerror = (event) => {
    const map: Record<string, DictationError> = {
      'not-allowed': 'not-allowed',
      'service-not-allowed': 'not-allowed',
      'no-speech': 'no-speech',
      'audio-capture': 'audio-capture',
      network: 'network',
      'language-not-supported': 'language',
    };
    if (event.error !== 'aborted') options.onError(map[event.error] ?? 'unknown');
  };
  recognition.onend = () => {
    if (finalText.trim()) options.onFinal(finalText.trim());
    options.onEnd();
  };
  try {
    recognition.start();
  } catch {
    return null;
  }
  return {
    stop: () => recognition.stop(),
    abort: () => {
      finalText = '';
      recognition.abort();
    },
  };
}
