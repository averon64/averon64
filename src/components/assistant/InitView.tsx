'use client';

import type { CSSProperties, ReactNode } from 'react';
import { CONTACT } from '@/content/site';
import type { LoadProgress } from '@/lib/assistant/engine/protocol';
import { formatBytes, mirrorHost, modelHosts, MODELS, type ModelTier } from '@/lib/assistant/models';
import type { AssistantState, InitStep } from '@/lib/assistant/store';
import { assistant } from '@/lib/assistant/store';
import { AlertIcon, CheckIcon, LockIcon } from './icons';
import styles from './Panel.module.css';

type Vars = CSSProperties & Record<`--${string}`, string>;

const STEPS: readonly { id: InitStep; title: string }[] = [
  { id: 'device', title: 'Checking WebGPU compatibility' },
  { id: 'download', title: 'Downloading model' },
  { id: 'engine', title: 'Initializing AI engine' },
  { id: 'knowledge', title: 'Preparing portfolio knowledge' },
  { id: 'ready', title: 'Ready to chat' },
];

const ORDER: Record<InitStep, number> = { device: 0, download: 1, engine: 2, knowledge: 3, ready: 4 };

function percent(fraction: number | null): string {
  return fraction === null ? '' : `${Math.floor(Math.min(1, Math.max(0, fraction)) * 100)}%`;
}

function minutesLeft(bytesLeft: number, rate: number): string {
  if (rate < 1000) return '';
  const seconds = bytesLeft / rate;
  if (seconds < 60) return 'under a minute left';
  return `about ${Math.round(seconds / 60)} min left`;
}

/** What's measurable about the step in progress: a detail line, and a fraction (null: not measurable). */
function activeDetail(step: InitStep, progress: LoadProgress | null): { text: string; fraction: number | null } {
  if (!progress) return { text: step === 'knowledge' ? 'Indexing what Averon AI knows' : 'Starting the AI engine', fraction: null };
  const { stage, weights, network } = progress;
  if (step === 'download') {
    if (stage === 'runtime') {
      const got = network.bytes ? ` · ${formatBytes(network.bytes)} received` : '';
      return { text: `Fetching the tokenizer and compiled GPU library${got}`, fraction: null };
    }
    if (weights && weights.cachedAtStart >= weights.total) return { text: 'Found on this device, no download needed', fraction: 1 };
    if (weights) {
      const rate = network.rate ? ` · ${formatBytes(network.rate)}/s` : '';
      const left = minutesLeft(weights.total - weights.bytes, network.rate);
      return { text: `${formatBytes(weights.bytes)} of ${formatBytes(weights.total)}${rate}${left ? ` · ${left}` : ''}`, fraction: progress.fraction };
    }
    return { text: progress.detail, fraction: progress.fraction };
  }
  if (stage === 'upload') return { text: `Loading the weights onto your GPU · ${percent(progress.fraction)}`, fraction: progress.fraction };
  if (stage === 'compile') return { text: `Compiling GPU programs · ${percent(progress.fraction)}`, fraction: progress.fraction };
  if (stage === 'warmup') return { text: 'Running a first test answer to warm up the GPU', fraction: null };
  return { text: progress.detail, fraction: progress.fraction };
}

function Step({ state, title, detail, fraction }: { state: 'pending' | 'active' | 'done' | 'error'; title: string; detail?: ReactNode; fraction?: number | null }) {
  const measurable = fraction !== null && fraction !== undefined;
  const vars: Vars = { '--p': `${Math.round((fraction ?? 0) * 100)}%` };
  return (
    <li className={styles.step} data-state={state}>
      <span className={styles.stepIcon} style={state === 'active' ? vars : undefined} data-indeterminate={state === 'active' && !measurable ? '' : undefined} aria-hidden="true">
        {state === 'done' && <CheckIcon />}
        {state === 'error' && <AlertIcon />}
      </span>
      <span className={styles.stepTitle}>{title}</span>
      {detail && <span className={styles.stepDetail}>{detail}</span>}
      {state === 'active' && (
        <span
          className={styles.bar}
          style={measurable ? vars : undefined}
          data-indeterminate={measurable ? undefined : ''}
          role="progressbar"
          aria-label={title}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={measurable ? Math.round((fraction ?? 0) * 100) : undefined}
        >
          <span />
        </span>
      )}
    </li>
  );
}

function deviceDetail(state: AssistantState): string {
  const { device } = state;
  if (!device) return '';
  const gpu = device.gpu ? [device.gpu.vendor, device.gpu.architecture].filter(Boolean).join(' ') : '';
  return `WebGPU available${gpu ? ` · ${gpu} GPU` : ''} · ${device.f16 ? 'half-precision (smaller) build' : 'full-precision build'}`;
}

function Progress({ state }: { state: AssistantState }) {
  const engine = state.engine;
  const step: InitStep = engine.status === 'loading' ? engine.step : engine.status === 'ready' ? 'ready' : 'device';
  const progress = engine.status === 'loading' ? engine.progress : null;
  const current = ORDER[step];
  const active = activeDetail(step, progress);
  const downloaded = progress?.network.bytes ?? 0;
  return (
    <ol className={styles.steps} aria-live="polite">
      {STEPS.map(({ id, title }) => {
        const order = ORDER[id];
        const s = order < current ? 'done' : order === current ? 'active' : 'pending';
        let detail: ReactNode = null;
        if (id === 'device' && s === 'done') detail = deviceDetail(state);
        if (id === 'download' && s === 'done') detail = downloaded > 1e6 ? `${formatBytes(downloaded)} downloaded` : 'Found on this device';
        if (s === 'active') detail = id === 'device' ? 'Looking for a GPU this browser can use' : active.text;
        return <Step key={id} state={s} title={title} detail={detail} fraction={s === 'active' ? (id === 'device' ? null : active.fraction) : undefined} />;
      })}
    </ol>
  );
}

function ModelChoice({ state }: { state: AssistantState }) {
  const precision = state.recommendation?.precision ?? 'f32';
  return (
    <fieldset className={styles.models}>
      <legend>Choose a model</legend>
      {(Object.keys(MODELS) as ModelTier[]).map((tier) => {
        const spec = MODELS[tier];
        const cache = state.cache[tier];
        const vram = spec.builds[precision].vramMB / 1000;
        return (
          <label key={tier} className={styles.model}>
            <input type="radio" name="averon-ai-model" value={tier} checked={state.tier === tier} onChange={() => assistant.selectTier(tier)} />
            <span className={styles.modelName}>{spec.name}</span>
            <span className={styles.modelFacts}>
              {formatBytes(spec.downloadBytes)} download · about {vram.toFixed(1)} GB of GPU memory ·{' '}
              <a href={spec.license.url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>
                {spec.license.name}
              </a>
            </span>
            <span className={styles.modelFacts}>{spec.summary}</span>
            {cache?.state === 'complete' && <span className={styles.badge}>Downloaded</span>}
            {cache?.state === 'partial' && cache.totalBytes && (
              <span className={`${styles.badge} ${styles.badgeMuted}`}>
                {formatBytes(cache.cachedBytes)} of {formatBytes(cache.totalBytes)} downloaded
              </span>
            )}
            {state.recommendation?.tier === tier && cache?.state !== 'complete' && <span className={styles.badge}>Suggested for this device</span>}
          </label>
        );
      })}
    </fieldset>
  );
}

function startLabel(state: AssistantState): string {
  const cache = state.cache[state.tier];
  if (cache?.state === 'complete') return 'Start Averon AI';
  if (cache?.state === 'partial') return 'Resume download and start';
  // name the source when it isn't the usual model hosts (a mirror, e.g. a local one in development)
  const mirror = mirrorHost();
  return `Download ${formatBytes(MODELS[state.tier].downloadBytes)}${mirror ? ` from ${mirror}` : ''} and start`;
}

const ADVICE: Record<string, string> = {
  'out-of-memory': 'Try the lite model, or close other tabs and apps that use the graphics card, then try again.',
  'device-lost': 'Try the lite model, or close other tabs and apps that use the graphics card, then try again.',
  network: 'Check the connection and try again. Files that finished downloading are kept, so it picks up where it stopped.',
  storage: 'Free some space for this site (for example by deleting other downloaded models in settings), then try again.',
  'webgpu-unavailable': 'A recent Chrome or Edge on a computer is the most reliable choice for running AI in the browser.',
  'f16-unsupported': 'Try again: the full-precision build will be used.',
};

export default function InitView({ state }: { state: AssistantState }) {
  const { engine } = state;

  if (engine.status === 'unchecked' || engine.status === 'checking') {
    return (
      <div className={styles.scroll}>
        <div className={styles.intro}>
          <h3 className={styles.heading}>
            Meet <span>Averon AI</span>
          </h3>
          <Progress state={state} />
        </div>
      </div>
    );
  }

  if (engine.status === 'unsupported') {
    return (
      <div className={styles.scroll}>
        <div className={styles.intro}>
          <h3 className={styles.heading}>
            Averon AI can&apos;t run <span>here</span>
          </h3>
          <p className={`${styles.note} ${styles.warn}`}>
            <AlertIcon />
            <span>{engine.note}</span>
          </p>
          <p className={styles.lead}>
            Averon AI runs an open-source language model inside your browser, which needs WebGPU and a capable graphics processor. It never falls back to a cloud AI service. Everything else on this site works as usual.
          </p>
          <p className={styles.fine}>
            Questions for Averon? Email <a href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a>.
          </p>
        </div>
      </div>
    );
  }

  if (engine.status === 'loading') {
    return (
      <div className={styles.scroll}>
        <div className={styles.intro}>
          <h3 className={styles.heading}>
            Starting <span>Averon AI</span>
          </h3>
          <p className={styles.lead}>
            {MODELS[engine.tier].name} is loading into your browser. You can keep browsing; closing this panel doesn&apos;t stop it.
          </p>
          <Progress state={state} />
          <div className={styles.actions}>
            <button type="button" className={styles.secondary} onClick={() => assistant.cancelInit()} data-autofocus>
              Cancel
            </button>
          </div>
          <p className={styles.fine}>Cancelling keeps the files that finished downloading, so the next start picks up from there.</p>
        </div>
      </div>
    );
  }

  if (engine.status === 'failed') {
    const tier = state.tier;
    // with a mirror set (development only), name it: a failed download usually means it isn't running
    const mirror = mirrorHost();
    const advice =
      engine.error.code === 'network' && mirror
        ? `They come from the mirror at ${mirror} (NEXT_PUBLIC_AI_MODEL_MIRROR): check that it's running, then try again.`
        : (ADVICE[engine.error.code] ?? 'Try again, or try the lite model.');
    return (
      <div className={styles.scroll}>
        <div className={styles.intro}>
          <h3 className={styles.heading}>
            Averon AI couldn&apos;t <span>start</span>
          </h3>
          <p className={`${styles.note} ${styles.warn}`} role="alert">
            <AlertIcon />
            <span>
              <strong>{engine.error.message}</strong> {advice}
            </span>
          </p>
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.primary}
              data-autofocus
              onClick={() => {
                assistant.dismissError();
                void assistant.initialize();
              }}
            >
              Try again
            </button>
            {tier === 'standard' && (
              <button
                type="button"
                className={styles.secondary}
                onClick={() => {
                  assistant.dismissError();
                  assistant.selectTier('lite');
                  void assistant.initialize();
                }}
              >
                Use the lite model
              </button>
            )}
            <button type="button" className={styles.secondary} onClick={() => assistant.dismissError()}>
              Back
            </button>
          </div>
        </div>
      </div>
    );
  }

  // idle: ready to start
  const spec = MODELS[state.tier];
  const cache = state.cache[state.tier];
  const needed = cache?.state === 'complete' ? 0 : Math.max(0, spec.downloadBytes - (cache?.cachedBytes ?? 0));
  const tight = state.device?.storageFree !== null && state.device?.storageFree !== undefined && needed > 0 && state.device.storageFree < needed * 1.1;
  const hosts = modelHosts();
  return (
    <div className={styles.scroll}>
      <div className={styles.intro}>
        <h3 className={styles.heading}>
          Meet <span>Averon AI</span>
        </h3>
        <p className={styles.lead}>
          An AI guide to Averon&apos;s work that runs entirely on your device: an open-source language model in your browser, with no cloud AI and no API keys. Ask it by text or voice.
        </p>
        <p className={styles.note}>
          <LockIcon />
          <span>
            <strong>Private by design.</strong> The model runs here, on WebGPU. What you type is never sent to a server, and the conversation is forgotten when you close the tab.
          </span>
        </p>
        {state.unloadedWhileAway && (
          <p className={styles.note}>
            <CheckIcon />
            <span>The model was paused to free your GPU&apos;s memory while the panel was closed. It&apos;s still downloaded, so it starts again in seconds.</span>
          </p>
        )}
        <ModelChoice state={state} />
        {state.recommendation?.note && (
          <p className={`${styles.note} ${styles.warn}`}>
            <AlertIcon />
            <span>{state.recommendation.note}</span>
          </p>
        )}
        {tight && (
          <p className={`${styles.note} ${styles.warn}`}>
            <AlertIcon />
            <span>
              Your browser may not have room to store this model: about {formatBytes(state.device!.storageFree!)} is free for this site and it needs {formatBytes(needed)}.
            </span>
          </p>
        )}
        <div className={styles.actions}>
          <button type="button" className={styles.primary} onClick={() => void assistant.initialize()} data-autofocus>
            {startLabel(state)}
          </button>
        </div>
        <p className={styles.fine}>
          {needed > 0 ? (
            <>
              On first use the model&apos;s files ({formatBytes(spec.downloadBytes)}) download from {hosts.join(' and ')}. Your browser keeps them, so later visits start without downloading. You can delete them in settings.
            </>
          ) : (
            <>The model is already stored in this browser; starting it takes a few seconds. You can delete it in settings.</>
          )}{' '}
          Model: {spec.name} by Alibaba Cloud&apos;s Qwen team, compiled for WebGPU by the MLC project.
        </p>
      </div>
    </div>
  );
}
