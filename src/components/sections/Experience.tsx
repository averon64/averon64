import { BriefcaseIcon, CodeIcon, RocketIcon } from '@/components/ui/icons';
import Section from '@/components/ui/Section';
import SectionIntro from '@/components/ui/SectionIntro';
import { EXPERIENCE, type Role } from '@/content/site';
import styles from './Experience.module.css';

function RoleIcon({ icon }: { icon: Role['icon'] }) {
  if (icon === 'briefcase') return <BriefcaseIcon />;
  if (icon === 'code') return <CodeIcon />;
  return <RocketIcon />;
}

export default function Experience() {
  return (
    <Section id="experience" labelledBy="experience-title">
      {/* no button for now: the résumé isn't published yet */}
      <SectionIntro content={EXPERIENCE} headingId="experience-title" />
      <ol className={styles.timeline}>
        {EXPERIENCE.items.map((role) => (
          <li key={role.title} className={styles.item}>
            <span className={styles.node} aria-hidden="true" />
            <span className={styles.icon} aria-hidden="true">
              <RoleIcon icon={role.icon} />
            </span>
            <div>
              <p className={styles.years}>{role.years}</p>
              <h3 className={styles.role}>{role.title}</h3>
              <p className={styles.summary}>{role.summary}</p>
            </div>
          </li>
        ))}
      </ol>
    </Section>
  );
}
