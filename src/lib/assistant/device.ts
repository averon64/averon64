/// <reference types="@webgpu/types" />
/**
 * What this browser and device can do for Averon AI, checked before anything is downloaded:
 * WebGPU and its half-precision feature, the GPU's buffer limits, memory hints, storage room for
 * the model files, and speech support. Nothing here starts a download or keeps a GPU device.
 */
import type { ModelTier, Precision } from './models';

export type WebGPUStatus =
  /** Ready to run models. */
  | 'ok'
  /** Page isn't served over HTTPS (or localhost), so WebGPU and caching are off. */
  | 'insecure'
  /** The browser has no WebGPU at all. */
  | 'no-api'
  /** WebGPU exists but no GPU was offered (disabled, blocklisted, or a remote session). */
  | 'no-adapter'
  /** Only a software (CPU) adapter: far too slow for a language model. */
  | 'software';

export interface DeviceReport {
  webgpu: WebGPUStatus;
  /** The GPU supports half-precision shaders (`shader-f16`), so the smaller q4f16 builds run. */
  f16: boolean;
  gpu: { vendor: string; architecture: string; description: string } | null;
  maxStorageBufferBindingSize: number | null;
  /** Approximate device RAM in GB, where the browser says (Chromium only). */
  memoryGB: number | null;
  /** Touch-first, small-screen device: a phone or tablet. */
  mobile: boolean;
  /** Bytes the site may still store. */
  storageFree: number | null;
  /** Cache API available (model files can be kept between visits). */
  cache: boolean;
}

export interface Recommendation {
  /** null: this device can't run local models. */
  tier: ModelTier | null;
  precision: Precision;
  /** Why, in a sentence for the visitor; empty when everything is fine. */
  note: string;
}

const MiB = 1024 * 1024;

function isMobile(): boolean {
  return window.matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820;
}

export async function inspectDevice(): Promise<DeviceReport> {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const report: DeviceReport = {
    webgpu: 'no-api',
    f16: false,
    gpu: null,
    maxStorageBufferBindingSize: null,
    memoryGB: nav.deviceMemory ?? null,
    mobile: isMobile(),
    storageFree: null,
    cache: typeof caches !== 'undefined',
  };
  try {
    const { quota, usage } = await navigator.storage.estimate();
    if (quota) report.storageFree = quota - (usage ?? 0);
  } catch {
    // storage estimates are optional
  }
  if (!window.isSecureContext) {
    report.webgpu = 'insecure';
    return report;
  }
  if (!nav.gpu) return report;
  let adapter: GPUAdapter | null = null;
  try {
    // no powerPreference: Chrome ignores it on Windows and logs a warning saying so
    adapter = await nav.gpu.requestAdapter();
  } catch {
    adapter = null;
  }
  if (!adapter) {
    report.webgpu = 'no-adapter';
    return report;
  }
  const info = adapter.info as GPUAdapterInfo & { isFallbackAdapter?: boolean };
  const fallback = info?.isFallbackAdapter ?? (adapter as GPUAdapter & { isFallbackAdapter?: boolean }).isFallbackAdapter ?? false;
  report.webgpu = fallback ? 'software' : 'ok';
  report.f16 = adapter.features.has('shader-f16');
  report.gpu = info ? { vendor: info.vendor, architecture: info.architecture, description: info.description } : null;
  report.maxStorageBufferBindingSize = adapter.limits.maxStorageBufferBindingSize;
  return report;
}

/** Which model, and which build of it, to offer this device. */
export function recommend(report: DeviceReport): Recommendation {
  const precision: Precision = report.f16 ? 'f16' : 'f32';
  switch (report.webgpu) {
    case 'insecure':
      return { tier: null, precision, note: 'Local AI needs a secure (HTTPS) connection.' };
    case 'no-api':
      return { tier: null, precision, note: "This browser doesn't support WebGPU, which local AI needs. Recent Chrome or Edge on a computer supports it, as do newer Safari and Firefox versions." };
    case 'no-adapter':
      return { tier: null, precision, note: 'WebGPU is turned off or no graphics processor is available to it in this browser.' };
    case 'software':
      return { tier: null, precision, note: 'This browser only offers a software GPU, which is far too slow to run a language model.' };
  }
  const binding = report.maxStorageBufferBindingSize ?? 0;
  if (binding < 128 * MiB) {
    return { tier: null, precision, note: "This GPU's buffer limits are too small for the models offered." };
  }
  if (report.mobile) {
    return { tier: 'lite', precision, note: 'On phones and tablets the lite model is the safer choice: it needs about half the memory.' };
  }
  if ((report.memoryGB !== null && report.memoryGB <= 4) || binding < 1024 * MiB) {
    return { tier: 'lite', precision, note: 'This device reports limited memory, so the lite model is suggested.' };
  }
  return { tier: 'standard', precision, note: '' };
}
