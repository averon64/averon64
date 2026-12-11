import { SoonButton } from '@/components/hero/ComingSoon';
import type { SectionIntroContent } from '@/content/site';
import { buttonClass } from './Button';
import { ArrowRightIcon } from './icons';
import styles from './SectionIntro.module.css';

/** A small cyan comet: a fading tail and a bright head, pointing at the label. `id` must be unique. */
export function Comet({ id }: { id: string }) {
  return (
    <svg viewBox="0 0 22 8" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={id} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#0fd9ee" stopOpacity="0" />
          <stop offset="1" stopColor="#0fd9ee" />
        </linearGradient>
      </defs>
      <path d="M0 3.4 15 3.1v1.8L0 4.6z" fill={`url(#${id})`} />
      <circle cx="17.5" cy="4" r="3" fill="#0fd9ee" />
      <circle cx="17.1" cy="3.6" r="1.1" fill="#d9fbff" />
    </svg>
  );
}

interface SectionIntroProps {
  content: SectionIntroContent;
  /** id for the heading, so the section can point at it with aria-labelledby. */
  headingId: string;
  /** What the call to action will lead to, for the "not connected yet" message. */
  ctaTarget?: string;
  /**
   * Opens the dialog the call to action leads to, once it exists; until then the button shows the
   * "not connected yet" message. Only from a client component, as it's a function.
   */
  onCta?: () => void;
  /** Let the text run wider, for a section where the intro has a broad column to itself. */
  wide?: boolean;
  className?: string;
}

/**
 * The intro beside each section: label, two-line heading with a gradient accent, text and, if the
 * content has one, a button.
 */
export default function SectionIntro({ content, headingId, ctaTarget, onCta, wide, className }: SectionIntroProps) {
  const { eyebrow, lead, accent, body, cta } = content;
  const classes = [styles.intro, wide && styles.wide, className].filter(Boolean).join(' ');
  const ctaClass = `${buttonClass('outline', 'sm')} ${styles.cta}`;
  return (
    <div className={classes}>
      <p className={styles.eyebrow}>
        <Comet id={`${headingId}-comet`} />
        <span className={styles.eyebrowText}>{eyebrow}</span>
      </p>
      <h2 className={styles.title} id={headingId}>
        {lead && <span>{lead}</span>}
        <span className={styles.accent}>{accent}</span>
      </h2>
      <p className={styles.body}>{body}</p>
      {cta &&
        (onCta ? (
          <button type="button" className={ctaClass} onClick={onCta} aria-haspopup="dialog">
            {cta}
            <ArrowRightIcon />
          </button>
        ) : (
          <SoonButton what={ctaTarget ?? cta} className={ctaClass}>
            {cta}
            <ArrowRightIcon />
          </SoonButton>
        ))}
    </div>
  );
}
