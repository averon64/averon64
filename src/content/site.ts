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

/**
 * A live product Averon contributed to. Averon worked on its core alongside the team that owns it,
 * and didn't build it from scratch: the site, and the assistant, must never say otherwise.
 */
export interface LiveProject {
  name: string;
  /** What the product is, in its own site's terms: a few words, 40 characters or so. */
  summary: string;
  /** The live site, opened in a new tab. */
  url: string;
  /**
   * A 16:11 screenshot of the live site's home page: public/assets/projects/sites/<image>-640 and
   * -1080, as AVIF and WebP (see ProjectsDialog.tsx). `position` (CSS object-position) moves it in
   * its frame if ever needed.
   */
  image: string;
  position?: string;
}

/**
 * One card: an area of work. Clicking it opens a carousel of the live products in it
 * (ProjectsBody.tsx, ProjectsDialog.tsx).
 */
export interface ProjectArea {
  title: string;
  /** Under the title. Fits the card on one line at 1250px and wider (up to about 137px of text). */
  category: string;
  /**
   * Card art: `name` picks the files in public/assets/projects/ (see ProjectsBody.tsx); `alt` says what
   * the picture shows, for screen readers. On desktop the card is narrower than the 16:11 art and
   * shows its middle three quarters; `position` (CSS object-position) moves that window, e.g.
   * '0% 50%' to keep the left side.
   */
  image: { name: string; alt: string; position?: string };
  projects: readonly LiveProject[];
}

export const PROJECTS: SectionIntroContent & { items: readonly ProjectArea[] } = {
  eyebrow: 'My Projects',
  lead: 'Live',
  accent: 'Projects',
  body: 'Four areas of my work. Open one to see the live products where I contributed to the core development, working with the teams that own them.',
  cta: 'View All Projects',
  items: [
    {
      title: 'AI Engineering',
      category: 'AI chatbot',
      image: {
        name: 'ai-engineering',
        position: '10% 50%',
        alt: 'Concept mockup of an AI assistant: a chat prompt with quick actions, next to a glowing brain hologram.',
      },
      projects: [
        { name: 'Zypact', summary: 'AI answer measurement for B2B SaaS', url: 'https://zypact.vercel.app', image: 'zypact' },
        { name: 'BioReact', summary: 'AI-powered bioprocess optimization', url: 'https://www.bioreact.co', image: 'bioreact' },
        { name: 'folk', summary: 'AI characters who text you first', url: 'https://getfolk.app', image: 'folk' },
      ],
    },
    {
      title: 'Full-Stack Web',
      category: 'Dashboard',
      image: {
        name: 'full-stack',
        position: '0% 50%',
        alt: 'Concept mockup of a developer dashboard with sidebar navigation, stat cards, an analytics chart and an activity map.',
      },
      projects: [
        { name: 'FanForge', summary: 'Creator-first merch marketplace', url: 'https://www.fanforgecf.com', image: 'fanforge' },
        { name: 'Tranga Pods', summary: 'Micro-retail pods for venues', url: 'https://www.trangapods.com', image: 'tranga-pods' },
        { name: 'The Good Batch', summary: 'Brooklyn cookie bakery', url: 'https://thegoodbatch.com', image: 'the-good-batch' },
        { name: 'Boho Mood', summary: 'Boho fashion for women', url: 'https://boho-mood.com', image: 'boho-mood' },
        { name: 'Porter & York', summary: 'Premium meat delivery', url: 'https://porterandyork.com', image: 'porter-york' },
      ],
    },
    {
      title: 'Mobile Apps',
      category: 'iOS/Android',
      image: {
        name: 'mobile-apps',
        alt: 'Concept mockup of three phone screens from one app: analytics, a home screen with quick access, and a profile.',
      },
      projects: [
        { name: 'VivoCabs', summary: 'Ride-hailing mobile apps', url: 'https://www.vivocabs.com', image: 'vivocabs' },
        { name: 'SpotnRides', summary: 'AI-powered white-label taxi apps', url: 'https://www.spotnrides.com', image: 'spotnrides' },
        { name: 'White Label Fox', summary: 'Marketplace and on-demand apps', url: 'https://whitelabelfox.com', image: 'whitelabelfox' },
        { name: 'Onde', summary: 'Taxi booking software', url: 'https://onde.app', image: 'onde' },
      ],
    },
    {
      title: 'AI Automation',
      category: 'Workflows',
      image: {
        name: 'ai-automation',
        position: '90% 50%',
        alt: 'Concept mockup of an automation workflow builder linking a trigger, an AI agent and actions, next to a 3D virtual city.',
      },
      projects: [
        { name: 'xDial AI', summary: 'AI agent that skips the phone tree', url: 'https://xdial.ai', image: 'xdial' },
        { name: 'Orchid', summary: 'Personal assistant in your messages', url: 'https://orchid.ai', image: 'orchid' },
        { name: 'Ollie', summary: 'Personal AI assistant over text', url: 'https://ollie.ai', image: 'ollie' },
        { name: 'BPS Pro-Score', summary: 'AI scoring for every pool table', url: 'https://bpspro.co', image: 'bps-pro-score' },
      ],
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
