import Image from 'next/image';
import type { ReactNode } from 'react';
import { ButtonLink } from '@/components/ui/Button';
import { ArrowRightIcon, SocialIcon } from '@/components/ui/icons';
import { CONTACT, NAV, SOCIAL } from '@/content/site';
import styles from './Footer.module.css';

/**
 * The end of the page: the "Get In Touch" call to action (#contact) and the footer row.
 * `horizon` is the planet drawn behind them.
 */
export default function Footer({ horizon }: { horizon?: ReactNode }) {
  return (
    <footer className={styles.zone}>
      {horizon}
      <section id="contact" aria-labelledby="contact-title" className={styles.cta}>
        <div className={styles.capsule}>
          <p className={styles.eyebrow}>{CONTACT.eyebrow}</p>
          <h2 id="contact-title" className={styles.title}>
            {CONTACT.lead} <span className={styles.accent}>{CONTACT.accent}</span>
          </h2>
          <p className={styles.body}>{CONTACT.body}</p>
          <ButtonLink href={`mailto:${CONTACT.email}`} variant="primary">
            {CONTACT.cta}
            <ArrowRightIcon />
          </ButtonLink>
        </div>
      </section>

      <div className={styles.row}>
        <a href="#hero" className={styles.logo}>
          <Image src="/images/averon-logo.webp" width={309} height={240} alt="Averon Dev, back to top" unoptimized />
        </a>
        <nav aria-label="Footer">
          <ul className={styles.links}>
            {NAV.map(({ label, href }) => (
              <li key={href}>
                <a href={href}>{label}</a>
              </li>
            ))}
          </ul>
        </nav>
        <ul className={styles.social}>
          {SOCIAL.map(({ id, label, href }) => {
            // profiles open in a new tab, so the visitor keeps their place here; email opens the mail app
            const external = href.startsWith('http');
            return (
              <li key={id}>
                <a
                  href={href}
                  className={styles.icon}
                  title={label}
                  aria-label={external ? `${label} (opens in a new tab)` : label}
                  {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                >
                  <SocialIcon id={id} />
                </a>
              </li>
            );
          })}
        </ul>
        <p className={styles.copy}>
          © {process.env.BUILD_YEAR} Averon Dev. All rights reserved.
        </p>
      </div>
    </footer>
  );
}
