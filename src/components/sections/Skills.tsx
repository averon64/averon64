import type { CSSProperties } from 'react';
import { ChevronUpIcon, EllipsisIcon, TechLogo } from '@/components/ui/icons';
import Section from '@/components/ui/Section';
import SectionIntro from '@/components/ui/SectionIntro';
import { SKILLS, type Skill } from '@/content/site';
import styles from './Skills.module.css';
import Saturn from './Saturn';
import SkillsGrid from './SkillsGrid';

/** One skill's tile. Extra tiles carry their `order`, which staggers their entrance when revealed. */
function tile({ id, name }: Skill, order?: number) {
  const extra = order !== undefined;
  return (
    <li key={id} className={extra ? `${styles.tile} ${styles.extra}` : styles.tile} style={extra ? ({ '--i': order } as CSSProperties) : undefined}>
      <TechLogo id={id} />
      {name}
    </li>
  );
}

export default function Skills() {
  return (
    <Section id="skills" labelledBy="skills-title" backdrop={<Saturn />}>
      <SectionIntro content={SKILLS} headingId="skills-title" className={styles.intro} />
      <SkillsGrid more={SKILLS.more.map((skill, i) => tile(skill, i))} moreIcon={<EllipsisIcon />} lessIcon={<ChevronUpIcon />}>
        {SKILLS.items.map((skill) => tile(skill))}
      </SkillsGrid>
    </Section>
  );
}
