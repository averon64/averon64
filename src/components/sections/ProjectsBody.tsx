'use client';

import Image from 'next/image';
import { useState } from 'react';
import { ArrowRightIcon } from '@/components/ui/icons';
import SectionIntro from '@/components/ui/SectionIntro';
import type { PROJECTS, ProjectArea } from '@/content/site';
import ProjectsDialog, { Showcase, type ShowcaseItem, type ShowcaseSection } from './ProjectsDialog';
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
 * card's width in one and two columns, and on desktop up to 292px, since the 16:11 art covers the
 * card's 224:205 art box. Keep in step with the breakpoints in Projects.module.css and
 * Section.module.css.
 */
const ART_SIZES =
  '(max-width: 560px) calc(100vw - 32px), (max-width: 900px) calc(50vw - 25px), (max-width: 1100px) calc(50vw - 170px), 292px';

/** What the dialog shows: one area's projects, or every project. */
type View = { kind: 'area'; index: number } | { kind: 'all' };

/** An area's projects, each labelled with the area. */
const itemsOf = (area: ProjectArea): ShowcaseItem[] => area.projects.map((project) => ({ ...project, area: area.title }));

/**
 * The Projects section's content: the intro, whose "View All Projects" button opens every live
 * project in a carousel with a button for each area, and the four area cards, each opening its own
 * projects in a carousel. All open the same dialog.
 */
export default function ProjectsBody({ content }: { content: typeof PROJECTS }) {
  const areas = content.items;
  const allItems = areas.flatMap(itemsOf);
  const sections: ShowcaseSection[] = areas.map((area, i) => ({
    title: area.title,
    start: areas.slice(0, i).reduce((n, a) => n + a.projects.length, 0),
    count: area.projects.length,
  }));
  const [open, setOpen] = useState(false);
  /** The last view opened: it stays in the dialog while the dialog fades out. */
  const [view, setView] = useState<View | null>(null);
  /** Counts openings, so each one starts afresh from the first project. */
  const [session, setSession] = useState(0);

  const close = () => setOpen(false);
  const show = (next: View) => {
    setView(next);
    setSession((n) => n + 1);
    setOpen(true);
  };

  return (
    <>
      <SectionIntro
        content={content}
        headingId="projects-title"
        ctaTarget="The full projects list"
        onCta={() => show({ kind: 'all' })}
      />
      <div>
        <ul className={styles.grid}>
          {areas.map((area, i) => (
            <li key={area.title} className={styles.card}>
              <div className={styles.art}>
                <picture>
                  <source type="image/avif" srcSet={artSet(area.image.name, 'avif')} sizes={ART_SIZES} />
                  <source type="image/webp" srcSet={artSet(area.image.name, 'webp')} sizes={ART_SIZES} />
                  <Image
                    src={art(area.image.name, 1080, 'webp')}
                    width={1080}
                    height={743}
                    alt={area.image.alt}
                    className={styles.image}
                    style={area.image.position ? { objectPosition: area.image.position } : undefined}
                    unoptimized
                  />
                </picture>
                <div className={styles.meta}>
                  <h3 className={styles.title}>{area.title}</h3>
                  <p className={styles.category}>{area.category}</p>
                </div>
                <span className={styles.go}>
                  <ArrowRightIcon />
                </span>
              </div>
              {/* the products by name, so the page itself shows them, not only the carousel */}
              <ul className={styles.products}>
                {area.projects.map((project) => (
                  <li key={project.name}>{project.name}</li>
                ))}
              </ul>
              {/* covers the whole card, so a click anywhere on it opens the projects */}
              <button
                type="button"
                className={styles.open}
                aria-haspopup="dialog"
                aria-label={`${area.title}: see ${area.projects.length} live projects`}
                onClick={() => show({ kind: 'area', index: i })}
              />
            </li>
          ))}
        </ul>
        <ProjectsDialog open={open} onClose={close}>
          {view?.kind === 'all' && (
            <Showcase
              key={`all:${session}`}
              title="All Projects"
              items={allItems}
              sections={sections}
              running={open}
              onClose={close}
            />
          )}
          {view?.kind === 'area' && (
            <Showcase
              key={`${view.index}:${session}`}
              title={areas[view.index].title}
              items={itemsOf(areas[view.index])}
              running={open}
              onClose={close}
            />
          )}
        </ProjectsDialog>
      </div>
    </>
  );
}
