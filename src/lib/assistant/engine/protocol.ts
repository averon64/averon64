/**
 * Messages between the page and the engine worker (engine.worker.ts), which runs WebLLM off the
 * main thread so the page stays smooth while the model loads and thinks.
 */
import type { ModelMessage } from '../prompt';

/** What the worker needs to load a model: a WebLLM model record, trimmed to what's used. */
export interface EngineModel {
  id: string;
  url: string;
  lib: string;
  vramMB: number;
  contextWindow: number;
}

/**
 * Loading goes through these stages: the runtime files (configuration, tokenizer and compiled GPU
 * library), the weights (downloaded, or found in the browser cache), the weights copied to the GPU,
 * the GPU programs compiled, then one tiny test answer to warm everything up.
 */
export type LoadStage = 'runtime' | 'download' | 'upload' | 'compile' | 'warmup';

export interface LoadProgress {
  stage: LoadStage;
  /** Share of this stage done, 0 to 1; null where it can't be measured. */
  fraction: number | null;
  /** Weight bytes on this device (cached before, plus downloaded now), of the total. */
  weights: { bytes: number; total: number; cachedAtStart: number } | null;
  /** Everything received over the network during this load, the current rate, and open downloads. */
  network: { bytes: number; rate: number; active: number };
  elapsedMs: number;
  /** WebLLM's own progress line. */
  detail: string;
}

export interface LoadedInfo {
  modelId: string;
  /** The GPU WebLLM is using, as it names it. */
  gpu: string;
  loadMs: number;
  /** Bytes downloaded during this load (0 when everything came from the cache). */
  downloadedBytes: number;
}

export interface GenerateOptions {
  temperature: number;
  top_p: number;
  frequency_penalty: number;
  presence_penalty: number;
  max_tokens: number;
  /** Generation ends if the answer starts to contain one of these. */
  stop: string[];
}

export interface GenerationStats {
  promptTokens: number;
  completionTokens: number;
  /** Tokens per second reading the prompt, and writing the answer. */
  prefillRate: number | null;
  decodeRate: number | null;
  firstTokenMs: number | null;
  totalMs: number;
}

export type EngineErrorCode =
  | 'webgpu-unavailable'
  | 'f16-unsupported'
  | 'out-of-memory'
  | 'device-lost'
  | 'network'
  | 'storage'
  | 'context-overflow'
  | 'cancelled'
  | 'unknown';

export interface EngineError {
  code: EngineErrorCode;
  message: string;
}

export type ToWorker =
  | { type: 'load'; model: EngineModel }
  | { type: 'generate'; id: number; messages: ModelMessage[]; options: GenerateOptions }
  | { type: 'stop' }
  | { type: 'reset' }
  | { type: 'unload' };

export type FromWorker =
  | { type: 'progress'; progress: LoadProgress }
  | { type: 'loaded'; info: LoadedInfo }
  | { type: 'delta'; id: number; text: string }
  | { type: 'done'; id: number; text: string; finishReason: string; stats: GenerationStats | null }
  | { type: 'error'; id: number | null; error: EngineError }
  | { type: 'unloaded' }
  /** Development note (e.g. the model records drifting from WebLLM's own list). */
  | { type: 'warn'; message: string };
