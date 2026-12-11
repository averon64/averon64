import Section from '@/components/ui/Section';
import { PROJECTS } from '@/content/site';
import ProjectsBody from './ProjectsBody';

export default function Projects() {
  return (
    <Section id="projects" labelledBy="projects-title">
      <ProjectsBody content={PROJECTS} />
    </Section>
  );
}
