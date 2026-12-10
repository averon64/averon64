/**
 * The model manager: which models Averon AI can run, which build of one suits this device, and
 * what's already downloaded.
 *
 * Both models are Qwen2.5 Instruct (Apache-2.0), as compiled for WebGPU by the MLC project. Each
 * comes in two builds: q4f16 needs the GPU's `shader-f16` feature, q4f32 runs everywhere WebGPU
 * does. The records below match @mlc-ai/web-llm 0.2.89's prebuilt list (its `prebuiltAppConfig`);
 * the worker warns in development if they drift apart, which happens when WebLLM moves to new
 * model libraries, so check them when upgrading it.
 *
 * Model files are cached by WebLLM with the browser's Cache API, under three cache names. The
 * helpers here read and clear those caches directly, so the page can say what's downloaded without
 * loading the 7 MB engine.
 */

export type ModelTier = 'standard' | 'lite';
export type Precision = 'f16' | 'f32';

export interface ModelBuild {
  /** WebLLM's model_id. */
  id: string;
  /** Where the weights live (a Hugging Face repository). */
  url: string;
  /** The compiled WebGPU library (a .wasm file on GitHub). */
  lib: string;
  /** GPU memory WebLLM expects the model to use. */
  vramMB: number;
}

export interface ModelSpec {
  tier: ModelTier;
  name: string;
  /** e.g. "1.5B": billions of parameters. */
  size: string;
  summary: string;
  license: { name: string; url: string };
  /** Bytes to download: weights, tokenizer and GPU library. Measured from the published files. */
  downloadBytes: number;
  contextWindow: number;
  builds: Record<Precision, ModelBuild>;
}

const HF = 'https://huggingface.co/mlc-ai/';
const LIBS = 'https://raw.githubusercontent.com/mlc-ai/binary-mlc-llm-libs/main/web-llm-models/v0_2_87/base/';

export const MODELS: Record<ModelTier, ModelSpec> = {
  standard: {
    tier: 'standard',
    name: 'Qwen2.5 1.5B Instruct',
    size: '1.5B',
    summary: 'Best answers. For desktops and laptops with a recent GPU.',
    license: { name: 'Apache-2.0', url: 'https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct/blob/main/LICENSE' },
    downloadBytes: 886e6,
    contextWindow: 4096,
    builds: {
      f16: { id: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC', url: `${HF}Qwen2.5-1.5B-Instruct-q4f16_1-MLC`, lib: `${LIBS}Qwen2-1.5B-Instruct-q4f16_1_cs1k-webgpu.wasm`, vramMB: 1630 },
      f32: { id: 'Qwen2.5-1.5B-Instruct-q4f32_1-MLC', url: `${HF}Qwen2.5-1.5B-Instruct-q4f32_1-MLC`, lib: `${LIBS}Qwen2-1.5B-Instruct-q4f32_1_cs1k-webgpu.wasm`, vramMB: 1889 },
    },
  },
  lite: {
    tier: 'lite',
    name: 'Qwen2.5 0.5B Instruct',
    size: '0.5B',
    summary: 'A third of the download and half the memory, for weaker devices. Less reliable: it gets facts wrong more often.',
    license: { name: 'Apache-2.0', url: 'https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct/blob/main/LICENSE' },
    downloadBytes: 296e6,
    contextWindow: 4096,
    builds: {
      f16: { id: 'Qwen2.5-0.5B-Instruct-q4f16_1-MLC', url: `${HF}Qwen2.5-0.5B-Instruct-q4f16_1-MLC`, lib: `${LIBS}Qwen2-0.5B-Instruct-q4f16_1_cs1k-webgpu.wasm`, vramMB: 945 },
      f32: { id: 'Qwen2.5-0.5B-Instruct-q4f32_1-MLC', url: `${HF}Qwen2.5-0.5B-Instruct-q4f32_1-MLC`, lib: `${LIBS}Qwen2-0.5B-Instruct-q4f32_1_cs1k-webgpu.wasm`, vramMB: 1060 },
    },
  },
};

/**
 * Optional mirror for the model files, set at build time: `NEXT_PUBLIC_AI_MODEL_MIRROR=https://…/`.
 * Files keep their original host and path under it, e.g.
 * `<mirror>huggingface.co/mlc-ai/<model>/resolve/main/tensor-cache.json` and
 * `<mirror>raw.githubusercontent.com/mlc-ai/…/<lib>.wasm`. Unset, files come from Hugging Face and
 * GitHub directly.
 */
const MIRROR = process.env.NEXT_PUBLIC_AI_MODEL_MIRROR ?? '';

function mirrored(url: string): string {
  if (!MIRROR) return url;
  return `${MIRROR.replace(/\/?$/, '/')}${url.replace(/^https:\/\//, '')}`;
}

/** A build with its URLs as this site fetches them (through the mirror, if one is set). */
export function resolveBuild(spec: ModelSpec, precision: Precision): ModelBuild {
  const build = spec.builds[precision];
  return { ...build, url: mirrored(build.url), lib: mirrored(build.lib) };
}

/** The mirror's host when model files come from one (a development setting), else null. */
export function mirrorHost(): string | null {
  return MIRROR ? new URL(MIRROR).host : null;
}

/** The hosts model files come from, for the privacy notice. */
export function modelHosts(): string[] {
  const mirror = mirrorHost();
  return mirror ? [mirror] : ['huggingface.co', 'raw.githubusercontent.com'];
}

/** The weights' base URL as WebLLM uses it: `<repo>/resolve/main/`. */
export function weightsBaseUrl(url: string): string {
  let base = url.endsWith('/') ? url : `${url}/`;
  if (!/.+\/resolve\/.+\//.test(base)) base += 'resolve/main/';
  return base;
}

/** WebLLM's cache names (Cache API). */
const CACHES = { model: 'webllm/model', config: 'webllm/config', wasm: 'webllm/wasm' } as const;

export interface CacheState {
  /** `complete`: every weight file is stored; `partial`: an interrupted download. */
  state: 'none' | 'partial' | 'complete' | 'unavailable';
  /** Weight bytes stored, and the total (known once the manifest is stored). */
  cachedBytes: number;
  totalBytes: number | null;
}

function cacheApi(): CacheStorage | null {
  return typeof caches !== 'undefined' ? caches : null;
}

interface TensorManifest {
  records: { dataPath: string; nbytes: number }[];
}

/**
 * What's stored of a build's weights. Mirrors WebLLM's own check (`hasModelInCache`): the weight
 * manifest is cached and so is every shard it lists.
 */
export async function cacheState(build: ModelBuild): Promise<CacheState> {
  const api = cacheApi();
  if (!api) return { state: 'unavailable', cachedBytes: 0, totalBytes: null };
  try {
    if (!(await api.has(CACHES.model))) return { state: 'none', cachedBytes: 0, totalBytes: null };
    const cache = await api.open(CACHES.model);
    const base = weightsBaseUrl(build.url);
    const manifest = await cache.match(new URL('tensor-cache.json', base).href);
    if (!manifest) return { state: 'none', cachedBytes: 0, totalBytes: null };
    const { records } = (await manifest.json()) as TensorManifest;
    const keys = new Set((await cache.keys()).map((r) => r.url));
    let cachedBytes = 0;
    let totalBytes = 0;
    for (const r of records) {
      totalBytes += r.nbytes;
      if (keys.has(new URL(r.dataPath, base).href)) cachedBytes += r.nbytes;
    }
    return { state: cachedBytes >= totalBytes ? 'complete' : cachedBytes > 0 ? 'partial' : 'none', cachedBytes, totalBytes };
  } catch {
    return { state: 'unavailable', cachedBytes: 0, totalBytes: null };
  }
}

/** Removes everything stored for a build: weights, tokenizer, config and GPU library. */
export async function deleteBuild(build: ModelBuild): Promise<void> {
  const api = cacheApi();
  if (!api) return;
  const base = weightsBaseUrl(build.url);
  for (const name of Object.values(CACHES)) {
    if (!(await api.has(name))) continue;
    const cache = await api.open(name);
    for (const request of await cache.keys()) {
      if (request.url.startsWith(base) || request.url === build.lib) await cache.delete(request);
    }
  }
}

/** Removes every model file this site stored, whichever model it belongs to. */
export async function deleteAllModels(): Promise<void> {
  const api = cacheApi();
  if (!api) return;
  for (const name of Object.values(CACHES)) await api.delete(name);
}

/** Bytes the browser lets this site store, and how many it already uses. */
export async function storageEstimate(): Promise<{ quota: number; usage: number } | null> {
  try {
    const { quota, usage } = await navigator.storage.estimate();
    return quota ? { quota, usage: usage ?? 0 } : null;
  } catch {
    return null;
  }
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(2)} GB`;
  if (bytes >= 1e6) return `${Math.round(bytes / 1e6)} MB`;
  if (bytes >= 1e3) return `${Math.round(bytes / 1e3)} KB`;
  return `${Math.round(bytes)} B`;
}
