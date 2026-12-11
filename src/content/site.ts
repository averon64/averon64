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
  /** The button under the text; leave it out for none (as Experience does while there's no résumé). */
  cta?: string;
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
  /**
   * What the product does and offers, in a sentence or two from its own site, written to follow
   * `summary` without repeating it. Shown under the summary in the Projects carousel (up to three
   * lines on desktop, so 230 characters or so), and Averon AI explains the product with the two.
   * About the product only: Averon's part in it is always the same, contributing to its core
   * development, and the site and the assistant say that themselves.
   */
  description: string;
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
   * the picture shows, for screen readers. AI tools and search engines read `alt` too, so it calls the
   * art an illustration (it isn't a screenshot of any of the products) and never a concept or mockup,
   * which they take as a label for the products themselves. On desktop the card is narrower than the
   * 16:11 art and shows its middle three quarters; `position` (CSS object-position) moves that window,
   * e.g. '0% 50%' to keep the left side.
   */
  image: { name: string; alt: string; position?: string };
  /** What the area's products are, in a few words, for Averon AI (not shown on the page). */
  about: string;
  /**
   * Named on the card, so visitors and crawlers see the real products without opening it, and shown
   * in full in its carousel.
   */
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
        alt: 'Illustration of an AI assistant: a chat prompt with quick actions, next to a glowing brain hologram.',
      },
      about: 'AI products',
      projects: [
        { name: 'Zypact', summary: 'AI answer measurement for B2B SaaS', url: 'https://zypact.vercel.app', image: 'zypact',
          description: 'It records how AI assistants answer chosen buyer questions, which competitors they mention and which sources they cite, and keeps the evidence so teams can compare retests.' },
        { name: 'BioReact', summary: 'AI-powered bioprocess optimization', url: 'https://www.bioreact.co', image: 'bioreact',
          description: 'It unifies fermentation and bioprocess data, pinpoints the variables that drive performance, and simulates growth, yield and viability before experiments are run.' },
        { name: 'folk', summary: 'AI characters that text you first', url: 'https://getfolk.app', image: 'folk',
          description: 'You give the characters a world, write the opening scene and play a part in the story, in the app or simply by text.' },
      ],
    },
    {
      title: 'Full-Stack Web',
      category: 'Dashboard',
      image: {
        name: 'full-stack',
        position: '0% 50%',
        alt: 'Illustration of a developer dashboard with sidebar navigation, stat cards, an analytics chart and an activity map.',
      },
      about: 'web platforms and online stores',
      projects: [
        { name: 'FanForge', summary: 'Creator-first merch marketplace', url: 'https://www.fanforgecf.com', image: 'fanforge',
          description: 'Official and fan-made merch from independent sellers in one place: shoppers browse curated products by category, and sellers list on a lightweight platform with no fee.' },
        { name: 'Tranga Pods', summary: 'Micro-retail pods for venues', url: 'https://www.trangapods.com', image: 'tranga-pods',
          description: 'Self-sustaining Convenience and Fragrance Pods turn unused corners of a venue into retail hubs that earn revenue and keep guests inside for longer.' },
        { name: 'The Good Batch', summary: 'Brooklyn cookie bakery', url: 'https://thegoodbatch.com', image: 'the-good-batch',
          description: 'A Clinton Hill, Brooklyn bakery known for its cookies, with cakes, coffee and ice cream sandwiches made from local ingredients, plus online ordering, catering and wholesale.' },
        { name: 'Boho Mood', summary: 'Boho fashion for women', url: 'https://boho-mood.com', image: 'boho-mood',
          description: 'An online store of flowing maxi dresses, delicate lace, embroidery and crochet details, with dresses, shirts, jackets and beach kimonos in a relaxed bohemian style.' },
        { name: 'Porter & York', summary: 'Premium meat delivery', url: 'https://porterandyork.com', image: 'porter-york',
          description: 'Restaurant-quality beef, wagyu, pork, lamb, chicken and seafood, hand-cut to order, aged 28+ days and delivered fresh, never frozen, with subscriptions.' },
      ],
    },
    {
      title: 'Mobile Apps',
      category: 'iOS/Android',
      image: {
        name: 'mobile-apps',
        alt: 'Illustration of three phone screens from one app: analytics, a home screen with quick access, and a profile.',
      },
      about: 'ride-hailing, taxi and on-demand apps',
      projects: [
        { name: 'VivoCabs', summary: 'Ride-hailing mobile apps', url: 'https://www.vivocabs.com', image: 'vivocabs',
          description: 'A white-label taxi app from FATbit Technologies for launching ride-hailing apps like Uber and Lyft: fully customizable, no coding needed, with fleet and booking management.' },
        { name: 'SpotnRides', summary: 'AI-powered white-label taxi apps', url: 'https://www.spotnrides.com', image: 'spotnrides',
          description: 'An Uber-style taxi app for airport, outstation, corporate and rental taxi firms, with automated dispatch, voice booking, multi-region support and source code the owner keeps.' },
        { name: 'White Label Fox', summary: 'Marketplace and on-demand apps', url: 'https://whitelabelfox.com', image: 'whitelabelfox',
          description: 'A clone and on-demand app development company that builds marketplace and commerce platforms, ready to deploy or fully custom, for startups and enterprises.' },
        { name: 'Onde', summary: 'Taxi booking software', url: 'https://onde.app', image: 'onde',
          description: 'A ride-hailing business platform, formerly TaxiStartup, with customer and driver apps, a dispatch system and a web app that taxi businesses brand and run as their own.' },
      ],
    },
    {
      title: 'AI Automation',
      category: 'Workflows',
      image: {
        name: 'ai-automation',
        position: '90% 50%',
        alt: 'Illustration of an automation workflow builder linking a trigger, an AI agent and actions, next to a 3D virtual city.',
      },
      about: 'AI that handles tasks: phone calls, messages and scorekeeping',
      projects: [
        { name: 'xDial AI', summary: 'AI agent that skips the phone tree', url: 'https://xdial.ai', image: 'xdial',
          description: 'It dials any company, listens, presses the right options and waits on hold, then connects you to a person, mapping each phone menu as it goes so the next call is quicker.' },
        { name: 'Orchid', summary: 'Personal assistant in your messages', url: 'https://orchid.ai', image: 'orchid',
          description: 'It helps people stay organised, find information and get things done by message, connecting their tools, automating workflows and handling the busywork.' },
        { name: 'Ollie', summary: 'Personal AI assistant over text', url: 'https://ollie.ai', image: 'ollie',
          description: 'A privacy-first assistant that brings calendars, emails and to-dos together, catches deadlines and schedule changes, and texts what matters, with no app or login needed.' },
        { name: 'BPS Pro-Score', summary: 'AI scoring for every pool table', url: 'https://bpspro.co', image: 'bps-pro-score',
          description: 'One camera over each table scores pool games automatically, with training and replays, and nothing on the table, balls or cues has to change: hang it, plug it, play it.' },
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
