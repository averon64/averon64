/// <reference types="@webgpu/types" />
/**
 * The engine worker: runs WebLLM (MLCEngine) on WebGPU, off the page's main thread. The page
 * talks to it through ./client.ts with the messages in ./protocol.ts.
 *
 * Progress comes from two places. WebLLM reports each finished weight shard and each compiled GPU
 * program. Between shard reports (a 30 MB shard can take minutes on a slow line), the byte counter
 * below measures the downloads as they stream: WebLLM stores every file with `Cache.add()`, which
 * fetches natively, so this worker's `Cache.prototype.add` fetches and stores the same request
 * itself, counting the bytes on the way. Both numbers are measured, never estimated.
 */
import { MLCEngine, prebuiltAppConfig, type AppConfig, type ChatCompletionChunk, type CompletionUsage, type InitProgressReport } from '@mlc-ai/web-llm';
import type { EngineError, EngineModel, FromWorker, GenerateOptions, GenerationStats, LoadProgress, LoadStage, ToWorker } from './protocol';
import type { ModelMessage } from '../prompt';

const scope = self as unknown as {
  postMessage(message: FromWorker): void;
  onmessage: ((event: MessageEvent<ToWorker>) => void) | null;
};
const post = (message: FromWorker) => scope.postMessage(message);

// Everything this worker downloads is fetched without a Referer header. Hugging Face refuses any
// request whose Referer is a *.workers.dev page, which is where this site is hosted: it answers with
// an HTML 404 that has no CORS headers, so the browser reports a CORS error and the model never
// loads. The Origin header CORS needs is still sent. (Seen in December 2026.)
const nativeFetch = self.fetch.bind(self);
self.fetch = (input, init) => nativeFetch(input, { ...init, referrerPolicy: 'no-referrer' });

const MODEL_CACHE = 'webllm/model';
const SHARD = /params_shard_\d+\.bin$/;

// ---- download byte counter ---------------------------------------------------------------------

const net = {
  bytes: 0,
  shardBytes: 0,
  active: 0,
  /** Shards this load has started downloading (so they aren't also counted as cached). */
  started: new Set<string>(),
  /** Recent [time, total bytes] samples, for the rate. */
  samples: [] as [number, number][],
};

function rate(now: number): number {
  const recent = net.samples.filter(([t]) => now - t <= 3000);
  net.samples = recent;
  if (recent.length < 2) return 0;
  const [t0, b0] = recent[0];
  const [t1, b1] = recent[recent.length - 1];
  return t1 > t0 ? ((b1 - b0) * 1000) / (t1 - t0) : 0;
}

function counted(response: Response, shard: boolean): Response {
  if (!response.body) return response;
  const reader = response.body.getReader();
  net.active++;
  let open = true;
  const close = () => {
    if (open) net.active--;
    open = false;
  };
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) {
          close();
          controller.close();
          return;
        }
        net.bytes += value.byteLength;
        if (shard) net.shardBytes += value.byteLength;
        net.samples.push([performance.now(), net.bytes]);
        controller.enqueue(value);
        onBytes();
      } catch (error) {
        close();
        controller.error(error);
      }
    },
    cancel(reason) {
      close();
      return reader.cancel(reason);
    },
  });
  return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers });
}

// Same contract as the native add(): fetch, fail on an HTTP error, store.
Cache.prototype.add = async function add(this: Cache, request: RequestInfo | URL): Promise<void> {
  const req = request instanceof Request ? request : new Request(request);
  const shard = SHARD.test(req.url);
  if (shard) net.started.add(req.url);
  const response = await fetch(req);
  if (!response.ok) throw new TypeError(`Couldn't download ${req.url} (HTTP ${response.status})`);
  await this.put(req, counted(response, shard));
};

// ---- loading -----------------------------------------------------------------------------------

let engine: MLCEngine | null = null;

const load = {
  startedAt: 0,
  stage: 'runtime' as LoadStage,
  fraction: null as number | null,
  detail: 'Fetching the model configuration, tokenizer and GPU library',
  weights: null as { total: number; cachedAtStart: number } | null,
  lastPost: 0,
  /** The GPU, as WebLLM names it when loading finishes ("WebGPU - nvidia"). */
  gpu: 'WebGPU',
};

function snapshot(): LoadProgress {
  const now = performance.now();
  const weights = load.weights;
  let fraction = load.fraction;
  let weightBytes = 0;
  if (weights) {
    weightBytes = Math.min(weights.total, weights.cachedAtStart + net.shardBytes);
    if (load.stage === 'download') fraction = weights.total ? weightBytes / weights.total : null;
    if (load.stage !== 'download') weightBytes = weights.total;
  }
  return {
    stage: load.stage,
    fraction,
    weights: weights ? { bytes: weightBytes, total: weights.total, cachedAtStart: weights.cachedAtStart } : null,
    network: { bytes: net.bytes, rate: rate(now), active: net.active },
    elapsedMs: now - load.startedAt,
    detail: load.detail,
  };
}

function report(force = false) {
  const now = performance.now();
  if (!force && now - load.lastPost < 200) return;
  load.lastPost = now;
  post({ type: 'progress', progress: snapshot() });
}

function onBytes() {
  if (engine && load.startedAt) report();
}

/** Reads the weight manifest WebLLM just stored: the total size, and what was cached before this load. */
async function inspectWeights(baseUrl: string) {
  try {
    const cache = await caches.open(MODEL_CACHE);
    const manifest = await cache.match(new URL('tensor-cache.json', baseUrl).href);
    if (!manifest) return;
    const { records } = (await manifest.json()) as { records: { dataPath: string; nbytes: number }[] };
    const keys = new Set((await cache.keys()).map((r) => r.url));
    let total = 0;
    let cachedAtStart = 0;
    for (const r of records) {
      const url = new URL(r.dataPath, baseUrl).href;
      total += r.nbytes;
      if (keys.has(url) && !net.started.has(url)) cachedAtStart += r.nbytes;
    }
    load.weights = { total, cachedAtStart };
    report(true);
  } catch {
    // progress falls back to WebLLM's per-shard reports
  }
}

function onInitProgress(baseUrl: string) {
  return ({ text, progress }: InitProgressReport) => {
    if (text.startsWith('Start to fetch params')) {
      load.stage = 'download';
      load.detail = 'Downloading model weights';
      void inspectWeights(baseUrl);
    } else if (text.startsWith('Fetching param cache')) {
      load.stage = 'download';
      load.detail = text.replace(/ It can take a while.*$/, '');
      if (!load.weights) load.fraction = progress;
    } else if (text.startsWith('Loading model from cache')) {
      load.stage = 'upload';
      load.fraction = progress;
      load.detail = text;
    } else if (text.startsWith('Loading GPU shader modules')) {
      load.stage = 'compile';
      load.fraction = progress;
      load.detail = text;
    } else if (text.startsWith('Finish loading on ')) {
      load.gpu = text.slice('Finish loading on '.length);
      load.fraction = 1;
      load.detail = text;
    } else {
      load.detail = text;
    }
    report(true);
  };
}

/** In development, flags model records that no longer match the installed WebLLM's own list. */
function checkRecord(model: EngineModel) {
  if (process.env.NODE_ENV === 'production') return;
  const own = prebuiltAppConfig.model_list.find((r) => r.model_id === model.id);
  const tail = (url: string) => url.replace(/^.*?(huggingface\.co|raw\.githubusercontent\.com)/, '$1');
  if (!own) post({ type: 'warn', message: `${model.id} is not in this WebLLM version's model list.` });
  else if (tail(own.model_lib) !== tail(model.lib)) post({ type: 'warn', message: `${model.id}: WebLLM now uses ${own.model_lib}; update src/lib/assistant/models.ts.` });
}

async function loadModel(model: EngineModel) {
  checkRecord(model);
  Object.assign(load, { startedAt: performance.now(), stage: 'runtime', fraction: null, weights: null, lastPost: 0, gpu: 'WebGPU' });
  load.detail = 'Fetching the model configuration, tokenizer and GPU library';
  const baseUrl = model.url.replace(/\/?$/, '/') + (/\/resolve\//.test(model.url) ? '' : 'resolve/main/');
  const appConfig: AppConfig = {
    model_list: [
      {
        model: model.url,
        model_id: model.id,
        model_lib: model.lib,
        vram_required_MB: model.vramMB,
        low_resource_required: true,
        overrides: { context_window_size: model.contextWindow },
      },
    ],
    cacheBackend: 'cache',
  };
  engine = new MLCEngine({ appConfig, initProgressCallback: onInitProgress(baseUrl), logLevel: 'WARN' });
  report(true);
  const ticker = setInterval(() => report(true), 1000);
  try {
    await engine.reload(model.id);
    // A first, tiny answer runs every GPU program once. On a first visit the GPU driver finishes
    // preparing them here (it can take many seconds), on the start-up screen rather than on the
    // visitor's first question; later visits find them in the browser's shader cache.
    Object.assign(load, { stage: 'warmup', fraction: null, detail: 'Running a first test answer' });
    report(true);
    await engine.chat.completions.create({ messages: [{ role: 'user', content: 'Hi' }], max_tokens: 2, temperature: 0 });
    await engine.resetChat();
  } finally {
    clearInterval(ticker);
  }
  post({ type: 'loaded', info: { modelId: model.id, gpu: load.gpu, loadMs: performance.now() - load.startedAt, downloadedBytes: net.bytes } });
}

// ---- generation --------------------------------------------------------------------------------

function toStats(usage: CompletionUsage | undefined, totalMs: number): GenerationStats | null {
  if (!usage) return null;
  const extra = usage.extra;
  return {
    promptTokens: usage.prompt_tokens,
    completionTokens: usage.completion_tokens,
    prefillRate: extra?.prefill_tokens_per_s ?? null,
    decodeRate: extra?.decode_tokens_per_s ?? null,
    firstTokenMs: extra?.time_to_first_token_s != null ? extra.time_to_first_token_s * 1000 : null,
    totalMs,
  };
}

async function generate(id: number, messages: ModelMessage[], options: GenerateOptions) {
  if (!engine) throw new Error('The model is not loaded.');
  const started = performance.now();
  const chunks: AsyncIterable<ChatCompletionChunk> = await engine.chat.completions.create({
    messages,
    stream: true,
    stream_options: { include_usage: true },
    ...options,
  });
  let text = '';
  let finishReason = 'stop';
  let usage: CompletionUsage | undefined;
  for await (const chunk of chunks) {
    const choice = chunk.choices[0];
    const delta = choice?.delta?.content;
    if (delta) {
      text += delta;
      post({ type: 'delta', id, text: delta });
    }
    if (choice?.finish_reason) finishReason = choice.finish_reason;
    if (chunk.usage) usage = chunk.usage;
  }
  post({ type: 'done', id, text, finishReason, stats: toStats(usage, performance.now() - started) });
}

// ---- errors ------------------------------------------------------------------------------------

function classify(error: unknown): EngineError {
  const name = error instanceof Error ? error.name : '';
  const message = error instanceof Error ? error.message : String(error);
  const text = `${name} ${message}`;
  if (/WebGPUNotAvailable|WebGPUNotFound|navigator\.gpu|requestAdapter/i.test(text)) {
    return { code: 'webgpu-unavailable', message: "WebGPU isn't available to the AI engine in this browser." };
  }
  if (/ShaderF16|shader-f16/i.test(text)) return { code: 'f16-unsupported', message: "This GPU can't run the half-precision build of the model." };
  if (/DeviceLost|device (was )?lost/i.test(text)) {
    return { code: 'device-lost', message: 'The GPU stopped responding, usually because it ran out of memory.' };
  }
  if (/out of memory|OutOfMemory|allocat/i.test(text)) return { code: 'out-of-memory', message: 'The GPU ran out of memory for this model.' };
  if (/QuotaExceeded|quota/i.test(text)) return { code: 'storage', message: "The browser wouldn't store the model: not enough storage space." };
  if (/ContextWindowSizeExceeded/i.test(text)) return { code: 'context-overflow', message: 'The conversation is too long for the model.' };
  if (/AbortError|aborted/i.test(text)) return { code: 'cancelled', message: 'Loading was cancelled.' };
  if (/Failed to fetch|NetworkError|Load failed|Cannot fetch|Couldn't download|HTTP \d{3}|network/i.test(text)) {
    return { code: 'network', message: "Some model files couldn't be downloaded." };
  }
  return { code: 'unknown', message: message || 'Something went wrong in the AI engine.' };
}

// ---- messages ----------------------------------------------------------------------------------

let queue = Promise.resolve();

scope.onmessage = ({ data }) => {
  // stop must act at once, while a generation is running; everything else runs in order
  if (data.type === 'stop') {
    engine?.interruptGenerate();
    return;
  }
  queue = queue.then(async () => {
    try {
      switch (data.type) {
        case 'load':
          await loadModel(data.model);
          break;
        case 'generate':
          await generate(data.id, data.messages, data.options);
          break;
        case 'reset':
          await engine?.resetChat();
          break;
        case 'unload':
          await engine?.unload();
          engine = null;
          post({ type: 'unloaded' });
          break;
      }
    } catch (error) {
      post({ type: 'error', id: data.type === 'generate' ? data.id : null, error: classify(error) });
    }
  });
};
