'use client';

import dynamic from 'next/dynamic';
import Image from 'next/image';
import { Component, useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { canRunWebGL2, detectQuality } from '@/lib/about-scene/capability';
import { dock, SERVER_DOCK } from '@/lib/assistant/signals';
import { afterLoadingScreen } from '@/lib/loading/client';
import styles from './Dock.module.css';

// Both load on demand: the 3D character when the browser is idle (or the panel opens), the
// panel and everything behind it (including the AI engine, later still) on first open.
const CharacterCanvas = dynamic(() => import('./character/CharacterCanvas'), { ssr: false });
const AssistantPanel = dynamic(() => import('./AssistantPanel'), { ssr: false });

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

function subscribeReducedMotion(onChange: () => void) {
  const query = window.matchMedia(REDUCED_MOTION);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

/** Runs `task` when the browser has a moment to spare (or after `timeout` ms at the latest). */
function whenIdle(task: () => void, timeout = 4000): () => void {
  // Safari has no requestIdleCallback
  const idle = window as Partial<Pick<Window, 'requestIdleCallback' | 'cancelIdleCallback'>>;
  if (idle.requestIdleCallback && idle.cancelIdleCallback) {
    const id = idle.requestIdleCallback(task, { timeout });
    return () => idle.cancelIdleCallback?.(id);
  }
  const id = window.setTimeout(task, 1500);
  return () => window.clearTimeout(id);
}

/** Data saver on: keep to the poster until the visitor opens the assistant. */
function saveData(): boolean {
  return (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
}

/** If the 3D character fails (model download, WebGL), the poster stays and the assistant still works. */
class CharacterBoundary extends Component<{ onError(): void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.warn('Averon AI character:', error);
    this.props.onError();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/**
 * Averon AI on every page: a launcher orb in the corner with the 3D character inside, which opens
 * the assistant's panel. The character's canvas lives in one fixed box that moves between the orb
 * and the panel, so it's never rebuilt.
 */
export default function AssistantDock() {
  const { open } = useSyncExternalStore(dock.subscribe, dock.get, () => SERVER_DOCK);
  const still = useSyncExternalStore(subscribeReducedMotion, () => window.matchMedia(REDUCED_MOTION).matches, () => false);
  const [shown, setShown] = useState(false);
  const [hint, setHint] = useState(false);
  const [want3d, setWant3d] = useState(false);
  const [live, setLive] = useState(false);
  const [panelRequested, setPanelRequested] = useState(false);
  const [slotReady, setSlotReady] = useState(false);
  const [quality] = useState<'high' | 'low'>(() => (typeof window === 'undefined' ? 'low' : detectQuality()));

  const launcherRef = useRef<HTMLButtonElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const slotRef = useRef<HTMLElement | null>(null);

  // after the first screen has loaded: show the launcher, then fetch the character when idle
  useEffect(() => {
    let cancelIdle = () => {};
    let hintTimer = 0;
    let gone = false;
    void afterLoadingScreen().then(() => {
      if (gone) return;
      setShown(true);
      setHint(true);
      hintTimer = window.setTimeout(() => setHint(false), 5000);
      if (quality === 'high' && !saveData()) cancelIdle = whenIdle(() => setWant3d(canRunWebGL2()));
    });
    return () => {
      gone = true;
      cancelIdle();
      window.clearTimeout(hintTimer);
    };
  }, [quality]);

  /** Puts the canvas box over the orb, or over the panel's character area when it's open. */
  const place = useCallback(() => {
    const box = stageRef.current;
    const target = dock.get().open && slotRef.current ? slotRef.current : launcherRef.current;
    if (!box || !target) return;
    const r = target.getBoundingClientRect();
    box.style.transform = `translate(${Math.round(r.left)}px, ${Math.round(r.top)}px)`;
    box.style.width = `${Math.round(r.width)}px`;
    box.style.height = `${Math.round(r.height)}px`;
  }, []);

  useEffect(() => {
    // the panel slides into place over about 0.3 s, which no resize event reports: follow it
    let frame = 0;
    const until = performance.now() + 450;
    const follow = () => {
      place();
      if (performance.now() < until) frame = requestAnimationFrame(follow);
    };
    follow();
    window.addEventListener('resize', place);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', place);
    };
  }, [place, open, shown, want3d, slotReady]);

  // the panel's character area changes size with its caption (e.g. a "Stop speaking" button)
  const slotObserver = useRef<ResizeObserver | null>(null);
  const onSlot = useCallback(
    (el: HTMLElement | null) => {
      slotObserver.current?.disconnect();
      slotRef.current = el;
      setSlotReady(!!el);
      if (el) {
        slotObserver.current = new ResizeObserver(() => place());
        slotObserver.current.observe(el);
      }
      // the slot's size settles after layout; place on the next frame too
      requestAnimationFrame(place);
    },
    [place],
  );

  const openPanel = () => {
    setPanelRequested(true);
    if (!want3d && !saveData()) setWant3d(canRunWebGL2());
    dock.setOpen(true);
  };

  const closePanel = useCallback(() => {
    dock.setOpen(false);
    launcherRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closePanel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, closePanel]);

  const onReady = useCallback(() => setLive(true), []);
  const onCharacterError = useCallback(() => {
    setLive(false);
    setWant3d(false);
  }, []);
  const framing = open && slotReady ? 'stage' : 'bubble';

  return (
    <>
      <div className={styles.dock} data-shown={shown ? '' : undefined} data-open={open ? '' : undefined} data-hint={hint && !open ? '' : undefined}>
        <span className={styles.label} aria-hidden="true">
          Ask <span>Averon AI</span>
        </span>
        <button
          ref={launcherRef}
          type="button"
          className={styles.launcher}
          data-live={live ? '' : undefined}
          aria-label="Ask Averon AI, the site's on-device AI assistant"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls="averon-ai"
          onClick={openPanel}
          tabIndex={shown ? 0 : -1}
        >
          <Image className={styles.poster} src="/images/assistant/averon-ai-orb.webp" width={156} height={156} alt="" unoptimized />
        </button>
      </div>

      {want3d && (
        <div ref={stageRef} className={styles.stage} data-live={live ? '' : undefined} data-framing={framing} data-hidden={!shown || (open && !slotReady) ? '' : undefined} aria-hidden="true">
          <CharacterBoundary onError={onCharacterError}>
            <CharacterCanvas framing={framing} still={still} quality={quality} anchorRef={stageRef} onReady={onReady} />
          </CharacterBoundary>
        </div>
      )}

      {panelRequested && <AssistantPanel open={open} onClose={closePanel} onSlot={onSlot} characterLive={live} />}
    </>
  );
}
