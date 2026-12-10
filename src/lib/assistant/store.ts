/**
 * Averon AI's brain on the page: the conversation, the model's lifecycle, voice, and the
 * character's mood, as one external store React reads with useSyncExternalStore.
 *
 * Flow of a question: retrieval picks facts from the knowledge base → prompt.ts builds the
 * messages → the engine worker streams the answer → guard.ts takes out anything off-limits → each
 * piece is shown, spoken sentence by sentence (or mouthed silently when the voice is off) → the
 * turn joins the history.
 *
 * Loaded with the panel, never before. The engine (WebLLM, 7 MB) loads only when the visitor
 * presses Initialize.
 */
import { CONTACT } from '@/content/site';
import { GENERATION, IDLE_UNLOAD_MS } from './config';
import { inspectDevice, recommend, type DeviceReport, type Recommendation } from './device';
import type { EngineClient } from './engine/client';
import type { EngineError, GenerationStats, LoadedInfo, LoadProgress } from './engine/protocol';
import { breaksRules, correction, guard, rightMakers } from './guard';
import { CONTACT_LINE, fallbackAnswer } from './knowledge/documents';
import { buildIndex, retrieve, type IndexStats } from './knowledge/retrieval';
import { cacheState, deleteAllModels, deleteBuild, MODELS, resolveBuild, type CacheState, type ModelTier, type Precision } from './models';
import { buildMessages, buildSystemPrompt, questionWithFacts, type ModelTurn } from './prompt';
import { dock, type Mood } from './signals';
import { onDeviceRecognition, recognitionSupported, startDictation, type Dictation, type DictationError } from './voice/recognition';
import { defaultVoice, listVoices, Speaker, synthesisSupported, watchVoices, type VoiceOption } from './voice/synthesis';
import { SentenceSplitter, speakable } from './voice/text';
import { lipSync } from './voice/visemes';

/** The steps the initialisation screen walks through. */
export type InitStep = 'device' | 'download' | 'engine' | 'knowledge' | 'ready';

export type EngineState =
  | { status: 'unchecked' }
  | { status: 'checking' }
  | { status: 'unsupported'; note: string }
  /** Can run; no model loaded yet (or unloaded again). */
  | { status: 'idle' }
  | { status: 'loading'; step: InitStep; progress: LoadProgress | null; tier: ModelTier; precision: Precision }
  | { status: 'ready'; info: LoadedInfo; knowledge: IndexStats; tier: ModelTier; precision: Precision }
  | { status: 'failed'; error: EngineError };

export interface ChatMessage {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  status: 'streaming' | 'done' | 'stopped' | 'error';
  stats?: GenerationStats | null;
  error?: string;
  /** Knowledge entries the answer was given, by title. */
  sources?: string[];
}

export interface VoiceState {
  outputSupported: boolean;
  /** Answers are spoken aloud (the voice isn't muted). */
  speak: boolean;
  speaking: boolean;
  voices: VoiceOption[];
  voiceId: string | null;
  inputSupported: boolean;
  listening: boolean;
  /** What's been heard so far. */
  interim: string;
  /** Speech recognition runs on the device. */
  onDevice: boolean;
  /** The visitor agreed that audio may go to the browser's speech service. */
  consent: boolean;
  /** The notice about where audio goes is showing. */
  askConsent: boolean;
  error: string | null;
}

export interface AssistantState {
  device: DeviceReport | null;
  recommendation: Recommendation | null;
  tier: ModelTier;
  cache: Record<ModelTier, CacheState | null>;
  engine: EngineState;
  /** The model was unloaded to free memory while the panel was closed. */
  unloadedWhileAway: boolean;
  messages: ChatMessage[];
  generating: boolean;
  voice: VoiceState;
  mood: Mood;
}

interface Prefs {
  tier?: ModelTier;
  speak?: boolean;
  voiceId?: string | null;
  consent?: boolean;
}

const PREFS_KEY = 'averon-ai';

function readPrefs(): Prefs {
  try {
    return JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Prefs;
  } catch {
    return {};
  }
}

function writePrefs(patch: Prefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ ...readPrefs(), ...patch }));
  } catch {
    // preferences are a convenience
  }
}

const DICTATION_ERRORS: Record<DictationError, string> = {
  'not-allowed': 'Microphone access is blocked. Allow it in the browser to talk to Averon AI.',
  'no-speech': "I didn't hear anything. Try again, a little closer to the microphone.",
  'audio-capture': 'No microphone was found.',
  network: "The browser's speech service couldn't be reached.",
  language: "The browser can't recognise speech in this language.",
  unknown: 'Voice input stopped unexpectedly.',
};

export const INITIAL_STATE: AssistantState = {
  device: null,
  recommendation: null,
  tier: 'standard',
  cache: { standard: null, lite: null },
  engine: { status: 'unchecked' },
  unloadedWhileAway: false,
  messages: [],
  generating: false,
  voice: {
    outputSupported: false,
    speak: true,
    speaking: false,
    voices: [],
    voiceId: null,
    inputSupported: false,
    listening: false,
    interim: '',
    onDevice: false,
    consent: false,
    askConsent: false,
    error: null,
  },
  mood: 'idle',
};

class AssistantStore {
  private state: AssistantState = INITIAL_STATE;
  private listeners = new Set<() => void>();
  private client: EngineClient | null = null;
  private system = '';
  /** The conversation so far, as plain questions and the model's answers. */
  private turns: ModelTurn[] = [];
  private nextId = 1;
  private stopGeneration: (() => void) | null = null;
  private speaker: Speaker | null = null;
  private dictation: Dictation | null = null;
  private typing = false;
  /** The character looks attentive for a moment after a message arrives. */
  private heardUntil = 0;
  private moodTimer = 0;
  private idleTimer = 0;
  private cancelled = false;
  private onDeviceChecked = false;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getState = (): AssistantState => this.state;

  private set(patch: Partial<AssistantState>) {
    this.state = { ...this.state, ...patch };
    this.refreshMood(false);
    for (const listener of this.listeners) listener();
  }

  private setVoice(patch: Partial<VoiceState>) {
    this.set({ voice: { ...this.state.voice, ...patch } });
  }

  private updateMessage(id: number, patch: Partial<ChatMessage>) {
    this.set({ messages: this.state.messages.map((m) => (m.id === id ? { ...m, ...patch } : m)) });
  }

  // ---- mood ------------------------------------------------------------------------------------

  private computeMood(now: number): Mood {
    const s = this.state;
    if (s.engine.status === 'failed') return 'error';
    if (s.voice.listening || this.typing || now < this.heardUntil) return 'listening';
    const last = s.messages[s.messages.length - 1];
    if (!s.generating && last?.status === 'error') return 'error';
    if (s.engine.status === 'loading') return 'thinking';
    if (s.generating && !(last?.role === 'assistant' && last.text)) return 'thinking';
    if (s.generating || s.voice.speaking || lipSync.busy(now)) return 'speaking';
    return 'idle';
  }

  /** Recomputes the mood; time-based moods (just heard, still mouthing words) re-check themselves. */
  private refreshMood(emit = true) {
    const now = performance.now();
    const mood = this.computeMood(now);
    dock.setMood(mood);
    window.clearTimeout(this.moodTimer);
    if (now < this.heardUntil || (!this.state.generating && lipSync.busy(now))) {
      this.moodTimer = window.setTimeout(() => this.refreshMood(), 150);
    }
    if (mood !== this.state.mood) {
      this.state = { ...this.state, mood };
      if (emit) for (const listener of this.listeners) listener();
    }
  }

  /** The composer reports typing, so the character looks like it's listening. */
  setTyping(typing: boolean) {
    if (typing === this.typing) return;
    this.typing = typing;
    this.refreshMood();
  }

  // ---- panel -----------------------------------------------------------------------------------

  /** The panel opened or closed. Closing stops voice; a long absence unloads the model. */
  setOpen(open: boolean) {
    dock.setOpen(open);
    window.clearTimeout(this.idleTimer);
    if (open) {
      void this.check();
      return;
    }
    this.dictation?.abort();
    this.speaker?.cancel();
    this.idleTimer = window.setTimeout(() => {
      if (!dock.get().open && this.state.engine.status === 'ready' && !this.state.generating) {
        void this.unload().then(() => this.set({ unloadedWhileAway: true }));
      }
    }, IDLE_UNLOAD_MS);
  }

  // ---- device and model ------------------------------------------------------------------------

  /** Checks the device, the downloaded models and voice support (once). */
  async check() {
    if (this.state.engine.status !== 'unchecked') return;
    this.set({ engine: { status: 'checking' } });
    const prefs = readPrefs();
    this.setupVoice(prefs);
    const device = await inspectDevice();
    const recommendation = recommend(device);
    const tier = prefs.tier ?? recommendation.tier ?? 'standard';
    this.set({ device, recommendation, tier, engine: recommendation.tier ? { status: 'idle' } : { status: 'unsupported', note: recommendation.note } });
    await this.refreshCache();
  }

  async refreshCache() {
    const precision = this.state.recommendation?.precision ?? 'f32';
    const [standard, lite] = await Promise.all([cacheState(resolveBuild(MODELS.standard, precision)), cacheState(resolveBuild(MODELS.lite, precision))]);
    this.set({ cache: { standard, lite } });
  }

  selectTier(tier: ModelTier) {
    if (this.state.engine.status === 'loading' || this.state.engine.status === 'ready') return;
    writePrefs({ tier });
    this.set({ tier });
  }

  /** Downloads (if needed) and starts the selected model. Only ever called from a click. */
  async initialize() {
    const { engine, recommendation } = this.state;
    if (!recommendation?.tier || (engine.status !== 'idle' && engine.status !== 'failed')) return;
    const tier = this.state.tier;
    const spec = MODELS[tier];
    let precision = recommendation.precision;
    this.cancelled = false;
    this.set({ unloadedWhileAway: false, engine: { status: 'loading', step: 'download', progress: null, tier, precision } });
    const { EngineClient } = await import('./engine/client');
    for (let attempt = 0; attempt < 2; attempt++) {
      const build = resolveBuild(spec, precision);
      this.client?.terminate();
      const client = new EngineClient();
      this.client = client;
      client.onFatal = (error) => {
        if (this.client === client) this.fail(error);
      };
      try {
        const info = await client.load({ id: build.id, url: build.url, lib: build.lib, vramMB: build.vramMB, contextWindow: spec.contextWindow }, (progress) => {
          if (this.client !== client || this.state.engine.status !== 'loading') return;
          const step: InitStep = progress.stage === 'runtime' || progress.stage === 'download' ? 'download' : 'engine';
          this.set({ engine: { ...this.state.engine, step, progress } });
        });
        if (this.client !== client) return;
        this.set({ engine: { status: 'loading', step: 'knowledge', progress: null, tier, precision } });
        const knowledge = buildIndex();
        this.system = buildSystemPrompt(spec.name);
        this.turns = [];
        this.set({ engine: { status: 'ready', info, knowledge, tier, precision } });
        dock.cue('wave');
        void this.refreshCache();
        return;
      } catch (error) {
        if (this.client !== client) return;
        const failure = (error as { error?: EngineError }).error ?? { code: 'unknown', message: String(error) };
        // the GPU may refuse half precision after all: try the full-precision build once
        if (failure.code === 'f16-unsupported' && precision === 'f16') {
          precision = 'f32';
          continue;
        }
        if (this.cancelled) {
          this.set({ engine: { status: 'idle' } });
          void this.refreshCache();
        } else {
          this.fail(failure);
        }
        return;
      }
    }
  }

  /** Stops a download in progress. What's finished stays cached, so it resumes later. */
  cancelInit() {
    if (this.state.engine.status !== 'loading') return;
    this.cancelled = true;
    this.client?.terminate();
    this.client = null;
    this.set({ engine: { status: 'idle' } });
    void this.refreshCache();
  }

  private fail(error: EngineError) {
    this.stopGeneration?.();
    this.speaker?.cancel();
    this.client?.terminate();
    this.client = null;
    this.set({ engine: { status: 'failed', error }, generating: false });
    dock.cue('shake');
  }

  /** Releases the model and its GPU memory. The files stay cached for next time. */
  async unload() {
    this.stop();
    const client = this.client;
    this.client = null;
    if (this.state.engine.status === 'ready' || this.state.engine.status === 'loading') this.set({ engine: { status: 'idle' } });
    await client?.unload();
  }

  /**
   * Settings' Switch: back to the start screen with another model chosen. The running model is
   * unloaded (its files stay cached) and a download in progress is cancelled. The visitor starts
   * the new one from the start screen, which says what it will download first.
   */
  async chooseModel(tier: ModelTier) {
    if (this.state.engine.status === 'loading') this.cancelInit();
    else if (this.state.engine.status === 'ready') await this.unload();
    this.dismissError();
    this.selectTier(tier);
  }

  /** Goes back to the start screen after a failure. */
  dismissError() {
    if (this.state.engine.status === 'failed') this.set({ engine: { status: 'idle' } });
  }

  async deleteModel(tier: ModelTier) {
    const engine = this.state.engine;
    if ((engine.status === 'ready' || engine.status === 'loading') && engine.tier === tier) await this.unload();
    await Promise.all([deleteBuild(resolveBuild(MODELS[tier], 'f16')), deleteBuild(resolveBuild(MODELS[tier], 'f32'))]);
    await this.refreshCache();
  }

  async deleteAll() {
    await this.unload();
    await deleteAllModels();
    await this.refreshCache();
  }

  // ---- conversation ----------------------------------------------------------------------------

  async send(text: string) {
    const question = text.trim();
    const engine = this.state.engine;
    if (!question || this.state.generating || engine.status !== 'ready' || !this.client) return;
    this.dictation?.abort();
    this.speaker?.cancel();
    lipSync.stop();

    const previous = this.state.messages.filter((m) => m.role === 'user').map((m) => m.text).reverse();
    const { hits } = retrieve(question, previous);
    const modelQuestion = questionWithFacts(question, hits);
    const messages = buildMessages(this.system, this.turns, modelQuestion);

    const userId = this.nextId++;
    const replyId = this.nextId++;
    // a short "heard you" beat: the face reacts (and nods); it's too short to move the body (see the rig)
    this.heardUntil = performance.now() + 500;
    dock.cue('nod');
    this.set({
      generating: true,
      messages: [
        ...this.state.messages,
        { id: userId, role: 'user', text: question, status: 'done' },
        { id: replyId, role: 'assistant', text: '', status: 'streaming', sources: hits.map((h) => h.entry.title) },
      ],
    });

    const speak = this.state.voice.speak && !!this.state.voice.voiceId && dock.get().open;
    const splitter = new SentenceSplitter();
    let shown = '';
    const { result, stop } = this.client.generate(messages, GENERATION, (delta) => {
      shown += delta;
      this.updateMessage(replyId, { text: guard(shown).text });
      if (speak && this.state.voice.speak && dock.get().open) for (const sentence of splitter.push(delta)) this.say(sentence);
      else lipSync.stream(delta);
    });
    this.stopGeneration = stop;
    try {
      const answer = await result;
      const guarded = guard(answer.text);
      // what a taken-out sentence got wrong, said right: who really makes a product it credited
      // to Averon (first), and how to reach Averon after a made-up account (last)
      const before = guarded.misattributed.map(correction);
      const after = guarded.offLimits && !guarded.text.includes(CONTACT.email) ? [CONTACT_LINE] : [];
      // nothing usable was left (the model only repeated its instructions): answer from the facts
      const instead = answer.text.trim() && !guarded.text && !before.length && !after.length ? [fallbackAnswer(question)] : [];
      const text = [...before, guarded.text, ...after, ...instead].filter(Boolean).join('\n\n');
      if (speak && this.state.voice.speak) {
        for (const sentence of [...splitter.flush(), ...before, ...after, ...instead]) this.say(sentence);
      } else lipSync.endStream();
      // the history keeps the question as asked; facts go only with the newest question
      this.turns.push({ user: question, assistant: text });
      this.updateMessage(replyId, { text, status: answer.finishReason === 'abort' ? 'stopped' : 'done', stats: answer.stats });
    } catch (error) {
      const failure = (error as { error?: EngineError }).error;
      lipSync.stop();
      this.updateMessage(replyId, { status: 'error', error: failure?.message ?? 'The answer failed.' });
      dock.cue('shake');
      if (failure && (failure.code === 'device-lost' || failure.code === 'out-of-memory')) this.fail(failure);
    } finally {
      this.stopGeneration = null;
      this.set({ generating: false });
    }
  }

  /** Stops the answer being written and the voice. */
  stop() {
    this.stopGeneration?.();
    this.speaker?.cancel();
    lipSync.stop();
    this.refreshMood();
  }

  /** Forgets the conversation, on the page and in the engine. */
  clear() {
    this.stop();
    this.turns = [];
    this.client?.reset();
    this.set({ messages: [] });
  }

  // ---- voice -----------------------------------------------------------------------------------

  private setupVoice(prefs: Prefs) {
    const outputSupported = synthesisSupported();
    const inputSupported = recognitionSupported();
    this.setVoice({ outputSupported, inputSupported, speak: prefs.speak ?? true, consent: prefs.consent ?? false });
    if (outputSupported) {
      this.speaker = new Speaker();
      this.speaker.onChange = (speaking) => this.setVoice({ speaking });
      const refresh = () => {
        const voices = listVoices();
        const saved = prefs.voiceId && voices.find((v) => v.id === prefs.voiceId) ? prefs.voiceId : null;
        const voiceId = this.state.voice.voiceId && voices.some((v) => v.id === this.state.voice.voiceId) ? this.state.voice.voiceId : (saved ?? defaultVoice(voices)?.id ?? null);
        this.speaker?.setVoice(voiceId);
        this.setVoice({ voices, voiceId });
      };
      refresh();
      watchVoices(refresh);
    }
    // whether recognition can stay on the device is asked on first use of the microphone, not here:
    // it's optional, and at least one Chromium build crashes the page when asked
  }

  private lang(): string {
    return navigator.language?.toLowerCase().startsWith('en') ? navigator.language : 'en-US';
  }

  private say(markdown: string) {
    if (breaksRules(markdown)) return;
    const text = speakable(rightMakers(markdown));
    if (text) this.speaker?.say(text);
  }

  setSpeak(speak: boolean) {
    writePrefs({ speak });
    if (!speak) this.speaker?.cancel();
    this.setVoice({ speak });
  }

  chooseVoice(id: string) {
    writePrefs({ voiceId: id });
    this.speaker?.setVoice(id);
    this.setVoice({ voiceId: id });
  }

  /** Speaks an answer again, from the start. */
  readAloud(markdown: string) {
    if (!this.speaker || !this.state.voice.voiceId) return;
    this.speaker.cancel();
    const splitter = new SentenceSplitter();
    for (const sentence of [...splitter.push(markdown), ...splitter.flush()]) this.say(sentence);
  }

  /** Stops speaking (the answer stays on screen). */
  hush() {
    this.speaker?.cancel();
    lipSync.stop();
    this.refreshMood();
  }

  /** Starts listening, after the visitor has agreed to where the audio goes (if it leaves the device). */
  async listen() {
    if (!this.state.voice.inputSupported || this.state.voice.listening || this.state.engine.status !== 'ready') return;
    if (!this.onDeviceChecked) {
      this.onDeviceChecked = true;
      this.setVoice({ onDevice: await onDeviceRecognition(this.lang()) });
    }
    const v = this.state.voice;
    if (!v.onDevice && !v.consent) {
      this.setVoice({ askConsent: true, error: null });
      return;
    }
    this.speaker?.cancel();
    lipSync.stop();
    const dictation = startDictation({
      lang: this.lang(),
      onDevice: v.onDevice,
      onInterim: (interim) => this.setVoice({ interim }),
      onFinal: (text) => {
        this.setVoice({ interim: '' });
        void this.send(text);
      },
      onError: (error) => this.setVoice({ error: DICTATION_ERRORS[error] }),
      onEnd: () => {
        if (this.dictation === dictation) this.dictation = null;
        this.setVoice({ listening: false, interim: '' });
      },
    });
    if (!dictation) {
      this.setVoice({ error: DICTATION_ERRORS.unknown });
      return;
    }
    this.dictation = dictation;
    this.setVoice({ listening: true, interim: '', error: null });
  }

  /** Stops listening and sends what was heard. */
  stopListening() {
    this.dictation?.stop();
  }

  answerConsent(accept: boolean) {
    if (accept) writePrefs({ consent: true });
    this.setVoice({ askConsent: false, consent: accept || this.state.voice.consent });
    if (accept) void this.listen();
  }

  dismissVoiceError() {
    this.setVoice({ error: null });
  }
}

export const assistant = new AssistantStore();
