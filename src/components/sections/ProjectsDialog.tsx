'use client';

import Image from 'next/image';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { ArrowUpRightIcon, ChevronLeftIcon, ChevronRightIcon, PauseIcon, PlayIcon, XIcon } from '@/components/ui/icons';
import type { LiveProject } from '@/content/site';
import { runScene } from '@/lib/scene/runner';
import { createStarfield } from '@/lib/scene/starfield';
import { shot, shotSet } from './projectShots';
import styles from './ProjectsDialog.module.css';

/**
 * How wide a card draws its screenshot: 80% of the panel on phones, at most 64% of it elsewhere
 * (the panel is at most 940px). Keep in step with --slide-w in ProjectsDialog.module.css.
 */
const SHOT_SIZES = '(max-width: 560px) calc(80vw - 13px), min(602px, 64vw)';

/** How long a project stays before the next turn; the shown project's dot or bar segment fills over it. */
const SLIDE_MS = 6000;
/** Up to this many projects get a dot each; more get a slim progress bar instead. */
const MAX_DOTS = 10;
/** A swipe starts after this many pixels sideways, and turns the carousel after this many. */
const SWIPE_START = 8;
const SWIPE_TURN = 60;

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
const subscribeMotion = (onChange: () => void) => {
  const query = window.matchMedia(REDUCED_MOTION);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
};
const reducedMotion = () => window.matchMedia(REDUCED_MOTION).matches;
// Before hydration, assume motion is reduced: nothing turns until the browser says it may.
const reducedOnServer = () => true;

const subscribeVisibility = (onChange: () => void) => {
  document.addEventListener('visibilitychange', onChange);
  return () => document.removeEventListener('visibilitychange', onChange);
};
const pageVisible = () => document.visibilityState === 'visible';
const visibleOnServer = () => false;

/** The places a card can be: out of sight on either side, at the sides, or in the middle. */
type Place = 'far-left' | 'left' | 'center' | 'right' | 'far-right';
const placeOf = (rel: number): Place =>
  rel <= -2 ? 'far-left' : rel === -1 ? 'left' : rel === 0 ? 'center' : rel === 1 ? 'right' : 'far-right';

const mod = (n: number, m: number) => ((n % m) + m) % m;

/**
 * Where project `i` sits relative to the shown one, the short way round the ring. One exactly
 * halfway round goes on the side `dir` points to: the side it would come in from next.
 */
const relOf = (i: number, shown: number, count: number, dir: number) => {
  const d = mod(i - shown, count);
  if (d === 0) return 0;
  return d * 2 < count || (d * 2 === count && dir > 0) ? d : d - count;
};

interface ProjectsDialogProps {
  open: boolean;
  onClose: () => void;
  /** What it shows; its heading has the id projects-dialog-title. Closing it means setting `open` false. */
  children: ReactNode;
}

/**
 * The modal for the Projects section: one area's live products, or all of them, in a carousel
 * (Showcase, below). A native <dialog>, so focus stays inside, Escape closes it and focus returns
 * to the button that opened it.
 */
export default function ProjectsDialog({ open, onClose, children }: ProjectsDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const stars = useRef<HTMLCanvasElement>(null);
  /** Whether the current click started on the backdrop, so a drag out of the panel doesn't close it. */
  const downOnBackdrop = useRef(false);

  // The page sky's twinkling stars behind the dialog. The canvas lives here, not in the content
  // (which is rebuilt on every opening), so there's one WebGL context however often it opens. The
  // runner builds it on the first opening, runs it only while the dialog is open, the tab is shown
  // and motion is welcome, and stills it otherwise; until it runs, or without WebGL, the content's
  // still star tiles show instead.
  useEffect(() => {
    const canvas = stars.current;
    const el = dialog.current;
    if (!canvas || !el) return;
    return runScene({
      canvas,
      mode: 'loop',
      // the stars pan with the carousel, as the dialog's other layers do (data-progress: 0 to 1)
      create: () =>
        createStarfield(canvas, () => (Number(el.querySelector('[data-progress]')?.getAttribute('data-progress') ?? 0.5) - 0.5) * 18),
      onReady: () => {
        el.dataset.liveStars = '';
      },
      onFail: () => {
        delete el.dataset.liveStars;
      },
    });
  }, []);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) {
      el.showModal();
      // each opening starts at the top, whatever was scrolled last time (only once it's shown:
      // a closed dialog has no box to scroll)
      el.scrollTop = 0;
    } else if (!open && el.open) el.close();
  }, [open]);

  const close = useCallback(() => dialog.current?.close(), []);

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby="projects-dialog-title"
      onClose={onClose}
      // a click outside the panel lands on the dialog itself, behind which is the backdrop
      onPointerDown={(event) => {
        downOnBackdrop.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (downOnBackdrop.current && event.target === event.currentTarget) close();
      }}
    >
      <canvas ref={stars} className={styles.starfield} aria-hidden="true" />
      {children}
    </dialog>
  );
}

/** A project as the carousel shows it, with the area it belongs to. */
export interface ShowcaseItem extends LiveProject {
  area: string;
}

/** An area in the all-projects carousel: where its projects start, and how many there are. */
export interface ShowcaseSection {
  title: string;
  start: number;
  count: number;
}

interface ShowcaseProps {
  title: string;
  items: readonly ShowcaseItem[];
  /**
   * For the all-projects view: the areas, in order. Buttons under the title jump to each area's
   * first project, the one in view lit, and each card names its area.
   */
  sections?: readonly ShowcaseSection[];
  running: boolean;
  onClose: () => void;
}

/**
 * Projects on a 3D ring: the shown one in the middle, the previous and next ones turned toward it
 * at the sides, set back and dimmed, and the rest out of sight, ready to come in from either side.
 * Each card carries its own screenshot and words, so they always move together.
 *
 * Cards are moved by setting their data-pos, not by rendering, and CSS transitions do the motion,
 * so every card moves at once and a move made mid-way picks up from wherever the cards are. The
 * arrows, dots, area buttons, arrow keys, swipes, clicks on a side card and the timer all turn the
 * same ring. It turns on its own while the dialog is open and the page is in view, and stops while
 * the mouse is over it, a finger is on it or keyboard focus is in it, when the visitor pauses it,
 * or when they prefer reduced motion.
 */
export function Showcase({ title, items, sections, running, onClose }: ShowcaseProps) {
  const count = items.length;
  const stage = useRef<HTMLDivElement>(null);
  const areaRow = useRef<HTMLDivElement>(null);
  /** Each card's place relative to the shown one, as last set. */
  const rels = useRef<number[]>([]);
  /** The shown project, for handlers that run between renders. */
  const current = useRef(0);
  const drag = useRef<{ id: number; x: number; y: number; dx: number; on: boolean } | null>(null);
  /** The click that ends a swipe isn't a click on a card or a link. */
  const swallowClick = useRef(false);
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  /** A finger on it, or a swipe under way. */
  const [held, setHeld] = useState(false);
  /** What a screen reader hears after the visitor moves the carousel themselves. */
  const [announcement, setAnnouncement] = useState('');
  const reduced = useSyncExternalStore(subscribeMotion, reducedMotion, reducedOnServer);
  const visible = useSyncExternalStore(subscribeVisibility, pageVisible, visibleOnServer);
  const turning = running && visible && count > 1 && !paused && !hovered && !focused && !held && !reduced;
  /** In the all-projects view, the area of the project in view. */
  const section = sections ? sections.findIndex((s) => active >= s.start && active < s.start + s.count) : -1;
  /** How far through the projects the shown one is, 0 to 1. */
  const progress = count > 1 ? active / (count - 1) : 0.5;

  // Places every card before the first paint, without transitions: the first project in the
  // middle, the next on the right, the last on the left.
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    rels.current = Array.from({ length: count }, (_, i) => relOf(i, 0, count, 1));
    el.dataset.instant = '';
    Array.from(el.children).forEach((card, i) => {
      (card as HTMLElement).dataset.pos = placeOf(rels.current[i]);
    });
    void el.offsetWidth;
    delete el.dataset.instant;
  }, [count]);

  /**
   * Turns the ring by `by` projects; returns the one now shown. Cards in view slide to their new
   * places; one leaving goes out of sight on the side everything moves toward; one arriving starts
   * out of sight on the other side and comes in. With three projects the one leaving one side is
   * the one arriving at the other, so it passes behind the shown card, like a turning ring.
   */
  const move = useCallback(
    (by: number) => {
      const el = stage.current;
      if (!el || count < 2 || by === 0) return current.current;
      const dir = Math.sign(by);
      const next = mod(current.current + by, count);
      const cards = Array.from(el.children) as HTMLElement[];
      // Read first: which cards can be seen, counting any still fading out from the last move.
      const seen = cards.map((card, i) => Math.abs(rels.current[i]) <= 1 || Number(getComputedStyle(card).opacity) > 0.02);
      const targets = cards.map((_, i) => {
        const to = relOf(i, next, count, dir);
        if (Math.abs(to) <= 1) return to;
        return seen[i] ? -2 * dir : to;
      });
      // Then write: arriving cards jump, unseen, to the side the move comes from, and set off from there.
      const arriving = cards.filter((_, i) => Math.abs(targets[i]) <= 1 && !seen[i]);
      if (arriving.length) {
        for (const card of arriving) {
          card.dataset.instant = '';
          card.dataset.pos = placeOf(2 * dir);
        }
        void el.offsetWidth;
        for (const card of arriving) delete card.dataset.instant;
      }
      cards.forEach((card, i) => {
        card.dataset.pos = placeOf(targets[i]);
      });
      rels.current = targets;
      current.current = next;
      setActive(next);
      return next;
    },
    [count],
  );

  /** A move the visitor made: turns the ring and says where it landed. */
  const show = (by: number) => {
    if (count < 2 || by === 0) return;
    const next = move(by);
    setAnnouncement(`${next + 1} of ${count}: ${items[next].name}`);
  };

  useEffect(() => {
    if (!turning) return;
    const timer = window.setTimeout(() => move(1), SLIDE_MS);
    return () => window.clearTimeout(timer);
  }, [turning, active, move]);

  // Keeps the lit area button in view where the row is wider than the panel (on phones).
  useEffect(() => {
    const row = areaRow.current;
    const button = row?.children[section] as HTMLElement | undefined;
    if (!row || !button) return;
    row.scrollTo({
      left: button.offsetLeft - (row.clientWidth - button.offsetWidth) / 2,
      behavior: reduced ? 'auto' : 'smooth',
    });
  }, [section, reduced]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    show(event.key === 'ArrowLeft' ? -1 : 1);
  };

  // Swipes: the cards follow the finger (or mouse) once it has moved sideways, and a long enough
  // swipe turns the ring when it's let go; a short one settles back.
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (count < 2 || (event.pointerType === 'mouse' && event.button !== 0)) return;
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, on: false };
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const el = stage.current;
    if (!d || !el || event.pointerId !== d.id) return;
    const dx = event.clientX - d.x;
    if (!d.on) {
      if (Math.abs(dx) < SWIPE_START || Math.abs(dx) < Math.abs(event.clientY - d.y)) return;
      d.on = true;
      el.setPointerCapture(event.pointerId);
      el.dataset.dragging = '';
      setHeld(true);
    }
    d.dx = dx;
    el.style.setProperty('--drag', `${dx * 0.85}px`);
  };

  const endDrag = (event: PointerEvent<HTMLDivElement>, release: boolean) => {
    const d = drag.current;
    if (!d || event.pointerId !== d.id) return;
    drag.current = null;
    const el = stage.current;
    if (!d.on || !el) return;
    delete el.dataset.dragging;
    el.style.setProperty('--drag', '0px');
    setHeld(false);
    swallowClick.current = true;
    window.setTimeout(() => {
      swallowClick.current = false;
    }, 0);
    if (release && Math.abs(d.dx) > SWIPE_TURN) show(d.dx < 0 ? 1 : -1);
  };

  const onClickCapture = (event: MouseEvent<HTMLDivElement>) => {
    if (!swallowClick.current) return;
    swallowClick.current = false;
    event.preventDefault();
    event.stopPropagation();
  };

  // A click on a side card brings it to the middle. The side cards are inert, so the click lands
  // on the stage itself; one inside the shown card is that card's own.
  const onStageClick = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    const shown = stage.current?.children[current.current] as HTMLElement | undefined;
    if (!shown) return;
    const box = shown.getBoundingClientRect();
    if (event.clientX < box.left) show(-1);
    else if (event.clientX > box.right) show(1);
  };

  const timing = { '--slide-ms': `${SLIDE_MS}ms` } as CSSProperties;

  return (
    <div
      className={sections ? `${styles.panel} ${styles.withAreas}` : styles.panel}
      onKeyDown={onKeyDown}
      // how far through the projects the shown one is, 0 to 1: the scenery pans with it, by depth
      // (the CSS layers read --progress, the dialog's starfield data-progress)
      style={{ '--progress': progress } as CSSProperties}
      data-progress={progress}
    >
      {/* the page's own space behind everything: its two star layers and a nebula, plus blue haze */}
      <div className={styles.scene} aria-hidden="true">
        <span className={styles.haze} />
        <span className={styles.starsFaint} />
        <span className={styles.starsBright} />
        <span className={styles.nebula} />
      </div>

      <header className={styles.head}>
        <div>
          <p className={styles.eyebrow}>{count} live projects</p>
          <h2 className={styles.title} id="projects-dialog-title">
            {title}
          </h2>
        </div>
        <button type="button" className={styles.close} onClick={onClose} aria-label="Close">
          <XIcon />
        </button>
      </header>

      {sections && (
        <div className={styles.areas} ref={areaRow} role="group" aria-label="Go to an area">
          {sections.map((s, i) => (
            <button
              key={s.title}
              type="button"
              className={styles.areaButton}
              aria-current={i === section ? 'true' : undefined}
              onClick={() => show(s.start - current.current)}
            >
              {s.title}
              <span className={styles.areaCount}>{s.count}</span>
            </button>
          ))}
        </div>
      )}

      <p className={styles.note}>
        Live products where I contributed to the core development, working with the teams that own them.
      </p>

      <div
        className={styles.carousel}
        role="group"
        aria-roledescription="carousel"
        aria-label={`${title}: live projects`}
        onPointerEnter={(event) => event.pointerType === 'mouse' && setHovered(true)}
        onPointerLeave={(event) => event.pointerType === 'mouse' && setHovered(false)}
        // keyboard focus holds the slideshow still; a mouse click on a control doesn't
        onFocus={(event) => setFocused(event.target.matches(':focus-visible'))}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
        }}
        // a finger on it holds it still, so the timer never fights a swipe
        onTouchStart={() => setHeld(true)}
        onTouchEnd={() => setHeld(false)}
        onTouchCancel={() => setHeld(false)}
      >
        <div
          className={styles.stage}
          ref={stage}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={(event) => endDrag(event, true)}
          onPointerCancel={(event) => endDrag(event, false)}
          onClickCapture={onClickCapture}
          onClick={onStageClick}
        >
          {items.map((item, i) => {
            // the shown project, its neighbours and the next ones in line load now; the rest later
            const away = Math.min(mod(i - active, count), mod(active - i, count));
            return (
              <div
                key={item.name}
                className={styles.card}
                role="group"
                aria-roledescription="slide"
                aria-label={`${i + 1} of ${count}: ${item.name}`}
                inert={i !== active}
              >
                <div className={styles.shot}>
                  <picture>
                    <source type="image/avif" srcSet={shotSet(item.image, 'avif')} sizes={SHOT_SIZES} />
                    <source type="image/webp" srcSet={shotSet(item.image, 'webp')} sizes={SHOT_SIZES} />
                    <Image
                      src={shot(item.image, 1080, 'webp')}
                      width={1080}
                      height={743}
                      alt={`The ${item.name} home page`}
                      className={styles.image}
                      style={item.position ? { objectPosition: item.position } : undefined}
                      loading={away <= 2 ? 'eager' : 'lazy'}
                      draggable={false}
                      unoptimized
                    />
                  </picture>
                  <span className={styles.sheen} aria-hidden="true" />
                </div>
                {/* the name and summary beside the link, the description the card's full width below */}
                <div className={styles.caption}>
                  <div className={styles.text}>
                    {sections && <p className={styles.area}>{item.area}</p>}
                    <p className={styles.name}>{item.name}</p>
                    <p className={styles.summary}>{item.summary}</p>
                  </div>
                  <p className={styles.description} title={item.description}>
                    {item.description}
                  </p>
                  <a className={styles.visit} href={item.url} target="_blank" rel="noopener noreferrer">
                    Visit site
                    <ArrowUpRightIcon />
                    <span className={styles.srOnly}> (opens in a new tab)</span>
                  </a>
                </div>
                <span className={styles.dim} aria-hidden="true" />
                {/* its shadow on the floor, and the shown card's light caught there */}
                <span className={styles.ground} aria-hidden="true" />
              </div>
            );
          })}
        </div>

        {count > 1 && (
          <>
            <div className={styles.arrows}>
              <button type="button" className={styles.arrow} onClick={() => show(-1)} aria-label="Previous project">
                <ChevronLeftIcon />
              </button>
              <button type="button" className={styles.arrow} onClick={() => show(1)} aria-label="Next project">
                <ChevronRightIcon />
              </button>
            </div>

            <div className={styles.footer}>
              {count <= MAX_DOTS ? (
                <div className={styles.dots} data-turning={turning ? '' : undefined} style={timing}>
                  {items.map((item, i) => (
                    <button
                      key={item.name}
                      type="button"
                      className={styles.dot}
                      aria-label={`Show ${item.name}`}
                      aria-current={i === active ? 'true' : undefined}
                      onClick={() => show(i - current.current)}
                    />
                  ))}
                </div>
              ) : (
                // too many for dots: a bar with a segment per project, and a gap between areas
                <div className={styles.bar} data-turning={turning ? '' : undefined} style={timing} aria-hidden="true">
                  {items.map((item, i) => (
                    <span
                      key={item.name}
                      data-on={i === active ? '' : undefined}
                      data-done={i < active ? '' : undefined}
                      data-area-start={i > 0 && sections?.some((s) => s.start === i) ? '' : undefined}
                    />
                  ))}
                </div>
              )}
              <span className={styles.count} aria-hidden="true">
                {active + 1} / {count}
              </span>
              {!reduced && (
                <button
                  type="button"
                  className={styles.pause}
                  onClick={() => setPaused((p) => !p)}
                  aria-label={paused ? 'Play the slideshow' : 'Pause the slideshow'}
                >
                  {paused ? <PlayIcon /> : <PauseIcon />}
                </button>
              )}
            </div>
          </>
        )}

        <p className={styles.srOnly} aria-live="polite">
          {announcement}
        </p>
      </div>
    </div>
  );
}
