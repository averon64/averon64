'use client';

import Image from 'next/image';
import { useEffect, useId, useRef, useState } from 'react';
import { ASSISTANT_NAME } from '@/lib/assistant/config';
import { MODELS } from '@/lib/assistant/models';
import { assistant, type AssistantState } from '@/lib/assistant/store';
import type { Mood } from '@/lib/assistant/signals';
import ChatView from './ChatView';
import { BackIcon, ChipIcon, CloseIcon, MutedIcon, SlidersIcon, VolumeIcon } from './icons';
import InitView from './InitView';
import styles from './Panel.module.css';
import SettingsView from './SettingsView';
import { useAssistant } from './useAssistant';

const MOOD_LABEL: Record<Mood, string> = {
  idle: 'Ready',
  listening: 'Listening',
  thinking: 'Thinking',
  speaking: 'Speaking',
  error: 'Something went wrong',
};

function statusLine(state: AssistantState): string {
  switch (state.engine.status) {
    case 'unchecked':
    case 'checking':
      return 'Checking your device';
    case 'unsupported':
      return 'Not available in this browser';
    case 'idle':
      return state.unloadedWhileAway ? 'Paused to free memory' : 'Runs on your device';
    case 'loading':
      return 'Starting up';
    case 'failed':
      return "Couldn't start";
    case 'ready':
      return `${MOOD_LABEL[state.mood]} · on-device`;
  }
}

export interface AssistantPanelProps {
  open: boolean;
  onClose(): void;
  /** Receives the element the 3D character should be drawn over. */
  onSlot(element: HTMLElement | null): void;
  /** The 3D character is drawing; otherwise the stage shows its picture. */
  characterLive: boolean;
}

/** Averon AI's panel: the character's stage, and the start-up screen, conversation or settings. */
export default function AssistantPanel({ open, onClose, onSlot, characterLive }: AssistantPanelProps) {
  const state = useAssistant();
  const [view, setView] = useState<'main' | 'settings'>('main');
  const panelRef = useRef<HTMLElement>(null);
  const titleId = useId();
  const ready = state.engine.status === 'ready';

  useEffect(() => {
    assistant.setOpen(open);
  }, [open]);

  // focus moves into the panel when it opens, and to the new view when it changes
  useEffect(() => {
    if (!open) return;
    const id = requestAnimationFrame(() => {
      const panel = panelRef.current;
      const target = panel?.querySelector<HTMLElement>('[data-autofocus]') ?? panel?.querySelector<HTMLElement>('button');
      target?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(id);
  }, [open, view, ready]);

  const { voice, engine } = state;
  const voiceAvailable = voice.outputSupported && !!voice.voiceId;

  return (
    <section
      ref={panelRef}
      id="averon-ai"
      className={styles.panel}
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
      data-open={open ? '' : undefined}
      data-mood={state.mood}
      inert={!open}
    >
      <header className={styles.head}>
        {view === 'settings' && (
          <button type="button" className={styles.iconButton} onClick={() => setView('main')} aria-label="Back to the conversation">
            <BackIcon />
          </button>
        )}
        <div className={styles.title}>
          <h2 id={titleId} className={styles.name}>
            <span>{ASSISTANT_NAME.toUpperCase()}</span>
          </h2>
          <p className={styles.status}>
            <span className={styles.dot} aria-hidden="true" />
            {view === 'settings' ? 'Settings' : statusLine(state)}
          </p>
        </div>
        <div className={styles.tools}>
          <button
            type="button"
            className={styles.iconButton}
            aria-pressed={voice.speak && voiceAvailable}
            disabled={!voiceAvailable}
            onClick={() => assistant.setSpeak(!voice.speak)}
            aria-label={voice.speak ? 'Mute spoken answers' : 'Speak answers aloud'}
            title={!voiceAvailable ? 'No on-device voice in this browser (see settings)' : voice.speak ? 'Mute' : 'Unmute'}
          >
            {voice.speak && voiceAvailable ? <VolumeIcon /> : <MutedIcon />}
          </button>
          {view === 'main' && (
            <button type="button" className={styles.iconButton} onClick={() => setView('settings')} aria-label="Settings: voice, model and privacy">
              <SlidersIcon />
            </button>
          )}
          <button type="button" className={styles.iconButton} onClick={onClose} aria-label="Close Averon AI">
            <CloseIcon />
          </button>
        </div>
      </header>

      <div className={styles.stage}>
        <div ref={onSlot} className={styles.slot}>
          {!characterLive && <Image className={styles.slotPoster} src="/images/assistant/averon-ai-orb.webp" width={156} height={156} alt="" unoptimized />}
        </div>
        <div className={styles.caption}>
          {ready && <p className={styles.moodLabel}>{MOOD_LABEL[state.mood]}</p>}
          {voice.speaking && (
            <button type="button" className={`${styles.secondary} ${styles.small}`} onClick={() => assistant.hush()}>
              Stop speaking
            </button>
          )}
          <span className={styles.chip}>
            <ChipIcon />
            {engine.status === 'ready' ? `${MODELS[engine.tier].name} · ${engine.info.gpu.replace(/^WebGPU - /, '')}` : 'Runs in your browser with WebGPU'}
          </span>
        </div>
      </div>

      <div className={styles.main}>
        {view === 'settings' ? <SettingsView state={state} onModelChosen={() => setView('main')} /> : ready ? <ChatView state={state} /> : <InitView state={state} />}
      </div>
    </section>
  );
}
