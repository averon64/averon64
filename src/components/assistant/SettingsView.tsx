'use client';

import { useState } from 'react';
import { formatBytes, modelHosts, MODELS, type ModelTier } from '@/lib/assistant/models';
import { assistant, type AssistantState } from '@/lib/assistant/store';
import { PowerIcon, TrashIcon } from './icons';
import styles from './Panel.module.css';

export default function SettingsView({ state, onModelChosen }: { state: AssistantState; onModelChosen: () => void }) {
  const { voice, engine, cache } = state;
  // the model running or loading, else the one chosen on the start screen
  const current = engine.status === 'ready' || engine.status === 'loading' ? engine.tier : state.tier;
  const canRun = !!state.recommendation?.tier;
  const [busy, setBusy] = useState(false);
  const chosen = voice.voices.find((v) => v.id === voice.voiceId) ?? null;
  const run = (task: () => Promise<void>) => {
    setBusy(true);
    void task().finally(() => setBusy(false));
  };
  const anyCached = (Object.keys(MODELS) as ModelTier[]).some((t) => (cache[t]?.cachedBytes ?? 0) > 0);

  return (
    <div className={styles.scroll}>
      <div className={styles.settings}>
        <section className={styles.section}>
          <h3>Voice</h3>
          <div className={styles.row}>
            <span>
              Speak answers
              <small>
                {!voice.outputSupported
                  ? "This browser can't speak."
                  : !voice.voiceId
                    ? 'No on-device voice here. Pick an online voice below to hear answers.'
                    : `${chosen?.name ?? 'Default voice'}${chosen?.local ? ', on this device' : ', online'}`}
              </small>
            </span>
            <button
              type="button"
              role="switch"
              className={styles.switch}
              aria-checked={voice.speak && !!voice.voiceId}
              aria-label="Speak answers"
              disabled={!voice.outputSupported || !voice.voiceId}
              onClick={() => assistant.setSpeak(!voice.speak)}
              data-autofocus
            />
          </div>
          {voice.voices.length > 0 && (
            <div className={styles.row}>
              <label htmlFor="averon-ai-voice">Voice</label>
              <select id="averon-ai-voice" className={styles.select} value={voice.voiceId ?? ''} onChange={(e) => assistant.chooseVoice(e.target.value)}>
                {!voice.voiceId && <option value="">Choose a voice</option>}
                {voice.voices.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.local ? 'on device' : 'online'})
                  </option>
                ))}
              </select>
            </div>
          )}
          {chosen && !chosen.local && <p className={styles.fine}>Online voices send the answer&apos;s text to the browser maker&apos;s speech service to be spoken. On-device voices keep it here.</p>}
          <div className={styles.row}>
            <span>
              Voice input
              <small>
                {!voice.inputSupported
                  ? "This browser doesn't support speech recognition; type instead."
                  : voice.onDevice
                    ? 'Recognised on this device: audio stays here.'
                    : "Uses the browser's speech service, which may send audio to its servers (Google in Chrome, Microsoft in Edge, Apple in Safari)."}
              </small>
            </span>
          </div>
        </section>

        <section className={styles.section}>
          <h3>Model</h3>
          {engine.status === 'ready' && (
            <div className={styles.row}>
              <span>
                {MODELS[engine.tier].name} is running
                <small>
                  {engine.precision === 'f16' ? 'q4f16' : 'q4f32'} build on {engine.info.gpu.replace(/^WebGPU - /, '')} · started in {(engine.info.loadMs / 1000).toFixed(1)} s ·{' '}
                  {engine.knowledge.entries} knowledge entries
                </small>
              </span>
              <button type="button" className={`${styles.secondary} ${styles.small}`} disabled={busy} onClick={() => run(() => assistant.unload())}>
                <PowerIcon />
                Unload
              </button>
            </div>
          )}
          {(Object.keys(MODELS) as ModelTier[]).map((tier) => {
            const c = cache[tier];
            const stored = c?.cachedBytes ?? 0;
            return (
              <div key={tier} className={styles.row}>
                <span>
                  {MODELS[tier].name}
                  <small>
                    {c?.state === 'unavailable'
                      ? "This browser can't keep model files."
                      : c?.state === 'complete'
                        ? `Downloaded: ${formatBytes(stored)} stored in this browser`
                        : c?.state === 'partial' && c.totalBytes
                          ? `Partly downloaded: ${formatBytes(stored)} of ${formatBytes(c.totalBytes)}`
                          : `Not downloaded (${formatBytes(MODELS[tier].downloadBytes)})`}
                  </small>
                </span>
                {canRun && tier !== current && (
                  <button
                    type="button"
                    className={`${styles.secondary} ${styles.small}`}
                    disabled={busy}
                    onClick={() => run(() => assistant.chooseModel(tier).then(onModelChosen))}
                    aria-label={`Switch to ${MODELS[tier].name}`}
                  >
                    Switch
                  </button>
                )}
                {stored > 0 && (
                  <button type="button" className={`${styles.secondary} ${styles.small}`} disabled={busy} onClick={() => run(() => assistant.deleteModel(tier))} aria-label={`Delete ${MODELS[tier].name} from this browser`}>
                    <TrashIcon />
                    Delete
                  </button>
                )}
              </div>
            );
          })}
          {anyCached && (
            <div className={styles.actions}>
              <button type="button" className={`${styles.secondary} ${styles.small}`} disabled={busy} onClick={() => run(() => assistant.deleteAll())}>
                Delete all model files
              </button>
            </div>
          )}
        </section>

        <section className={styles.section}>
          <h3>Conversation</h3>
          <div className={styles.row}>
            <span>
              {state.messages.length ? `${state.messages.length} messages` : 'No messages'}
              <small>Kept only in this tab&apos;s memory: closing or reloading the page forgets it.</small>
            </span>
            <button type="button" className={`${styles.secondary} ${styles.small}`} disabled={state.messages.length === 0} onClick={() => assistant.clear()}>
              Clear
            </button>
          </div>
        </section>

        <section className={styles.section}>
          <h3>Privacy</h3>
          <p className={styles.fine}>
            Answers are written by an open-source model running in this browser on WebGPU. Nothing you type is sent to an AI service or to this site&apos;s server. The model&apos;s files come from {modelHosts().join(' and ')} and are kept by your browser
            until you delete them here. Voice features use your browser&apos;s built-in speech, as described above.
          </p>
        </section>
      </div>
    </div>
  );
}
