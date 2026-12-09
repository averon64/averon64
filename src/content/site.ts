/**
 * Everything the page says, in one place.
 *
 * Most of it is placeholder copy taken from the design mockup (with its typos fixed). Entries marked
 * `placeholder: true` are stand-ins to replace with real ones before the site goes live.
 */
import type { SocialId, TechId } from '@/components/ui/icons';

/**
 * How the site introduces itself to search engines and link previews: the `<head>` metadata in
 * `app/layout.tsx` and the structured data in `components/StructuredData.tsx`.
 * `app/robots.txt` and `app/sitemap.xml` repeat `url`, so change it there too (e.g. for a custom domain).
 */
export const SITE = {
  url: 'https://averon.falconxxx.workers.dev',
  name: 'Averon',
  title: 'Averon | AI Engineer, Full-Stack & Mobile App Developer',
  description:
    'I transform ambitious ideas into intelligent digital products through AI, modern web technologies, and cross-platform mobile experiences.',
  roles: ['AI Engineer', 'Full-Stack Developer', 'Mobile App Developer'],
} as const;

/** The intro shown beside each section: a small label, a heading and a call to action. */
export interface SectionIntroContent {
  eyebrow: string;
  /** Plain first line of the heading; may be empty. */
  lead?: string;
  /** The highlighted words, drawn with the accent gradient. */
  accent: string;
  body: string;
  cta: string;
}

export const NAV = [
  { label: 'Home', href: '#hero' },
  { label: 'About', href: '#about' },
  { label: 'Projects', href: '#projects' },
  { label: 'Skills', href: '#skills' },
  { label: 'Experience', href: '#experience' },
  { label: 'Contact', href: '#contact' },
] as const;

export const TECH_STACK: readonly { id: TechId; name: string }[] = [
  { id: 'react', name: 'React' },
  { id: 'typescript', name: 'TypeScript' },
  { id: 'tailwind', name: 'Tailwind CSS' },
  { id: 'three', name: 'Three.js' },
  { id: 'gsap', name: 'GSAP' },
  { id: 'vercel', name: 'Vercel' },
];

export const ABOUT: SectionIntroContent = {
  eyebrow: 'About Me',
  lead: 'Turning Ideas into',
  accent: 'Digital Reality',
  body: "I'm a passionate AI engineer and full-stack developer, focused on creating innovative solutions that bridge technology and human potential, with expertise in modern web technologies, AI integration, and immersive digital experiences.",
  cta: 'Learn More',
};

export interface Project {
  title: string;
  category: string;
  /**
   * How far along the work is, shown before the category. Cards that show a mockup must say so, so
   * nobody takes it for a shipped product; leave it out for released work.
   */
  status?: 'Concept' | 'Experiment' | 'In progress';
  /**
   * Card art: `name` picks the files in public/assets/projects/ (see Projects.tsx); `alt` says what
   * the picture shows, for screen readers. On desktop the card is narrower than the 16:11 art and
   * shows its middle three quarters; `position` (CSS object-position) moves that window, e.g.
   * '0% 50%' to keep the left side.
   */
  image?: { name: string; alt: string; position?: string };
  placeholder?: true;
}

export const PROJECTS: SectionIntroContent & { items: readonly Project[] } = {
  eyebrow: 'My Projects',
  lead: 'Currently',
  accent: 'Exploring',
  body: "Concept designs for the areas I'm building skills in. These are mockups, not shipped products.",
  cta: 'View All Projects',
  // Each category line fits the card on one line at 1250px and wider (up to about 137px of text); check before lengthening.
  items: [
    {
      title: 'AI Engineering',
      status: 'Concept',
      category: 'AI chatbot',
      image: {
        name: 'ai-engineering',
        position: '10% 50%',
        alt: 'Concept mockup of an AI assistant: a chat prompt with quick actions, next to a glowing brain hologram.',
      },
    },
    {
      title: 'Full-Stack Web',
      status: 'Concept',
      category: 'Dashboard',
      image: {
        name: 'full-stack',
        position: '0% 50%',
        alt: 'Concept mockup of a developer dashboard with sidebar navigation, stat cards, an analytics chart and an activity map.',
      },
    },
    {
      title: 'Mobile Apps',
      status: 'Concept',
      category: 'iOS/Android',
      image: {
        name: 'mobile-apps',
        alt: 'Concept mockup of three phone screens from one app: analytics, a home screen with quick access, and a profile.',
      },
    },
    {
      title: 'AI Automation',
      status: 'Concept',
      category: 'Workflows',
      image: {
        name: 'ai-automation',
        position: '90% 50%',
        alt: 'Concept mockup of an automation workflow builder linking a trigger, an AI agent and actions, next to a 3D virtual city.',
      },
    },
  ],
};

export interface Skill {
  id: TechId;
  name: string;
}

export const SKILLS: SectionIntroContent & {
  items: readonly Skill[];
  /** Revealed by the "More" tile, in rows of five. */
  more: readonly Skill[];
} = {
  eyebrow: 'My Skills',
  lead: 'Technologies',
  accent: 'I Work With',
  body: 'A versatile toolkit to build powerful and scalable solutions.',
  cta: 'View Skills',
  items: [
    { id: 'react', name: 'React' },
    { id: 'typescript', name: 'TypeScript' },
    { id: 'tailwind', name: 'Tailwind CSS' },
    { id: 'three', name: 'Three.js' },
    { id: 'gsap', name: 'GSAP' },
    { id: 'next', name: 'Next.js' },
    { id: 'node', name: 'Node.js' },
    { id: 'python', name: 'Python' },
  ],
  more: [
    { id: 'javascript', name: 'JavaScript' },
    { id: 'reactnative', name: 'React Native' },
    { id: 'tensorflow', name: 'TensorFlow' },
    { id: 'postgresql', name: 'PostgreSQL' },
    { id: 'pytorch', name: 'PyTorch' },
    { id: 'mongodb', name: 'MongoDB' },
    { id: 'huggingface', name: 'Hugging Face' },
    { id: 'docker', name: 'Docker' },
    { id: 'cloudflare', name: 'Cloudflare' },
    { id: 'langchain', name: 'LangChain' },
  ],
};

export interface Role {
  years: string;
  title: string;
  summary: string;
  icon: 'briefcase' | 'code' | 'rocket';
  placeholder?: true;
}

export const EXPERIENCE: SectionIntroContent & { items: readonly Role[] } = {
  eyebrow: 'My Journey',
  accent: 'Experience',
  body: 'A timeline of my professional journey and achievements.',
  cta: 'View Full Resume',
  items: [
    { years: '2021 – 2022', title: 'Frontend Developer', summary: 'Building modern web apps with React and TypeScript.', icon: 'briefcase', placeholder: true },
    { years: '2022 – 2023', title: 'Full-Stack Developer', summary: 'Developing scalable solutions.', icon: 'code', placeholder: true },
    { years: '2023 – Present', title: 'AI Engineer', summary: 'Exploring the future of AI.', icon: 'rocket', placeholder: true },
  ],
};

export const CONTACT = {
  eyebrow: 'Get In Touch',
  lead: "Let's Create Something",
  accent: 'Amazing',
  body: "Have a project in mind? Let's talk!",
  cta: 'Contact Me',
  email: 'falconxxx475@gmail.com',
};

/**
 * Where to find me, shown as icons in the footer. `label` names each link for screen readers and
 * in its tooltip.
 */
export const SOCIAL: readonly { id: SocialId; label: string; href: string }[] = [
  { id: 'gmail', label: `Email ${CONTACT.email}`, href: `mailto:${CONTACT.email}` },
  { id: 'github', label: 'GitHub: averon64', href: 'https://github.com/averon64' },
];
