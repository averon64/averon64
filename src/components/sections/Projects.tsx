import Image from 'next/image';
import { SoonButton } from '@/components/hero/ComingSoon';
import { ArrowRightIcon } from '@/components/ui/icons';
import Section from '@/components/ui/Section';
import SectionIntro from '@/components/ui/SectionIntro';
import { PROJECTS } from '@/content/site';
import styles from './Projects.module.css';

/**
 * Card art: public/assets/projects/<name>-640 and <name>-1080, each as AVIF and as WebP (for
 * browsers without AVIF), all 16:11.
 */
const art = (name: string, width: 640 | 1080, format: 'avif' | 'webp') => `/assets/projects/${name}-${width}.${format}`;
const artSet = (name: string, format: 'avif' | 'webp') =>
  `${art(name, 640, format)} 640w, ${art(name, 1080, format)} 1080w`;

/**
 * How wide a card draws its art, so the browser can pick the smaller file where it's enough: the
 * card's width in one and two columns, and on desktop up to 292px, since the 16:11 art covers a
 * 224:205 card. Keep in step with the breakpoints here and in Section.module.css.
 */
const ART_SIZES =
  '(max-width: 560px) calc(100vw - 32px), (max-width: 900px) calc(50vw - 25px), (max-width: 1100px) calc(50vw - 170px), 292px';

export default function Projects() {
  return (
    <Section id="projects" labelledBy="projects-title">
      <SectionIntro content={PROJECTS} headingId="projects-title" ctaTarget="The full projects list" />
      <ul className={styles.grid}>
        {PROJECTS.items.map((project, i) => (
          <li key={project.title} className={styles.card}>
            {project.image ? (
              <picture>
                <source type="image/avif" srcSet={artSet(project.image.name, 'avif')} sizes={ART_SIZES} />
                <source type="image/webp" srcSet={artSet(project.image.name, 'webp')} sizes={ART_SIZES} />
                <Image
                  src={art(project.image.name, 1080, 'webp')}
                  width={1080}
                  height={743}
                  alt={project.image.alt}
                  className={styles.image}
                  style={project.image.position ? { objectPosition: project.image.position } : undefined}
                  unoptimized
                />
              </picture>
            ) : (
              <div className={`${styles.image} ${styles.placeholder}`} data-variant={i % 4} />
            )}
            <div className={styles.meta}>
              <h3 className={styles.title}>{project.title}</h3>
              <p className={styles.category}>
                {project.status && (
                  <>
                    <span className={styles.status}>{project.status}</span>
                    {' · '}
                  </>
                )}
                {project.category}
              </p>
            </div>
            <SoonButton what={`The ${project.title} case study`} className={styles.go} aria-label={`Open ${project.title}`}>
              <ArrowRightIcon />
            </SoonButton>
          </li>
        ))}
      </ul>
    </Section>
  );
}
