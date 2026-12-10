/**
 * The page's side of the engine: starts the worker, loads a model, streams answers, stops them,
 * and shuts the worker down (which frees the GPU memory the model used).
 *
 * Import this module with `import()` when the visitor asks for the model: creating the client is
 * what fetches the worker and WebLLM.
 */
import type { ModelMessage } from '../prompt';
import type { EngineError, EngineModel, FromWorker, GenerateOptions, GenerationStats, LoadedInfo, LoadProgress, ToWorker } from './protocol';

export interface GenerationResult {
  text: string;
  /** "stop" (finished), "length" (hit max_tokens) or "abort" (stopped by the visitor). */
  finishReason: string;
  stats: GenerationStats | null;
}

/** An engine failure, carrying the worker's classification. */
export class EngineFailure extends Error {
  constructor(readonly error: EngineError) {
    super(error.message);
    this.name = 'EngineFailure';
  }
}

interface Pending<T> {
  resolve(value: T): void;
  reject(error: EngineFailure): void;
}

export class EngineClient {
  private worker: Worker;
  private loading: (Pending<LoadedInfo> & { onProgress(p: LoadProgress): void }) | null = null;
  private generations = new Map<number, Pending<GenerationResult> & { onDelta(text: string): void }>();
  private unloading: Pending<void> | null = null;
  private nextId = 1;
  private closed = false;

  /** Errors that belong to no request: the GPU lost later on, or the worker crashing. */
  onFatal: (error: EngineError) => void = () => {};

  constructor() {
    this.worker = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module', name: 'averon-ai-engine' });
    this.worker.onmessage = (event: MessageEvent<FromWorker>) => this.receive(event.data);
    this.worker.onerror = (event) => {
      event.preventDefault();
      this.failAll({ code: 'unknown', message: event.message || "The AI engine couldn't start." });
    };
  }

  private send(message: ToWorker) {
    if (!this.closed) this.worker.postMessage(message);
  }

  private receive(message: FromWorker) {
    switch (message.type) {
      case 'progress':
        this.loading?.onProgress(message.progress);
        break;
      case 'loaded':
        this.loading?.resolve(message.info);
        this.loading = null;
        break;
      case 'delta':
        this.generations.get(message.id)?.onDelta(message.text);
        break;
      case 'done': {
        const pending = this.generations.get(message.id);
        this.generations.delete(message.id);
        pending?.resolve({ text: message.text, finishReason: message.finishReason, stats: message.stats });
        break;
      }
      case 'error': {
        const failure = new EngineFailure(message.error);
        if (message.id !== null && this.generations.has(message.id)) {
          this.generations.get(message.id)!.reject(failure);
          this.generations.delete(message.id);
        } else if (this.loading) {
          this.loading.reject(failure);
          this.loading = null;
        } else if (this.unloading) {
          this.unloading.reject(failure);
          this.unloading = null;
        } else {
          this.onFatal(message.error);
        }
        break;
      }
      case 'unloaded':
        this.unloading?.resolve();
        this.unloading = null;
        break;
      case 'warn':
        console.warn(`Averon AI: ${message.message}`);
        break;
    }
  }

  /** Rejects every open request; with nothing open, an unexpected failure is reported to `onFatal`. */
  private failAll(error: EngineError, expected = false) {
    const failure = new EngineFailure(error);
    const hadPending = expected || this.loading || this.generations.size > 0 || this.unloading;
    this.loading?.reject(failure);
    this.loading = null;
    for (const pending of this.generations.values()) pending.reject(failure);
    this.generations.clear();
    this.unloading?.reject(failure);
    this.unloading = null;
    if (!hadPending) this.onFatal(error);
  }

  /** Loads a model (downloading what isn't cached), reporting progress as it goes. */
  load(model: EngineModel, onProgress: (progress: LoadProgress) => void): Promise<LoadedInfo> {
    return new Promise((resolve, reject) => {
      this.loading = { resolve, reject, onProgress };
      this.send({ type: 'load', model });
    });
  }

  /** Streams an answer to `messages`. `stop()` ends it early; the result then has finishReason "abort". */
  generate(messages: ModelMessage[], options: GenerateOptions, onDelta: (text: string) => void): { result: Promise<GenerationResult>; stop(): void } {
    const id = this.nextId++;
    const result = new Promise<GenerationResult>((resolve, reject) => {
      this.generations.set(id, { resolve, reject, onDelta });
    });
    this.send({ type: 'generate', id, messages, options });
    return { result, stop: () => this.send({ type: 'stop' }) };
  }

  /** Forgets the conversation the engine has cached. */
  reset() {
    this.send({ type: 'reset' });
  }

  /** Unloads the model, then ends the worker. Gives up waiting after a few seconds. */
  async unload(): Promise<void> {
    if (this.closed) return;
    const done = new Promise<void>((resolve, reject) => {
      this.unloading = { resolve, reject };
      this.send({ type: 'unload' });
    });
    try {
      await Promise.race([done, new Promise((resolve) => setTimeout(resolve, 4000))]);
    } catch {
      // ending the worker below frees everything anyway
    }
    this.terminate();
  }

  /** Ends the worker at once (cancels a load in progress). Its GPU memory is released with it. */
  terminate() {
    if (this.closed) return;
    this.failAll({ code: 'cancelled', message: 'The AI engine was stopped.' }, true);
    this.closed = true;
    this.worker.terminate();
  }
}
