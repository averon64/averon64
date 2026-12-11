/**
 * What Averon AI knows: short, verified entries about Averon and this site. The assistant's
 * retrieval (./retrieval.ts) picks the entries that match a question and hands them to the model,
 * which is told to answer from them alone.
 *
 * Only facts with a source go here. Most entries are built from the site's own content
 * (src/content/site.ts), so they stay in step with the page: edit a role or a project there and
 * the assistant says the same. The rest repeat what Averon wrote in the GitHub profile README
 * (.github/readme/profile.config.mjs) or describe how this site is built. The `unknowns` entry
 * tells the model what the site doesn't say, so it doesn't fill the gaps in. One entry,
 * `ai-products`, is general knowledge instead: who makes well-known AI products, so the model
 * doesn't credit them to Averon.
 */
import { CONTACT, EXPERIENCE, PROJECTS, SITE, SKILLS, SOCIAL } from '@/content/site';
import { AI_PRODUCTS } from '../guard';

export interface KnowledgeEntry {
  id: string;
  /** A short heading, shown to the model with the entry. */
  title: string;
  /** Words a visitor might use for this topic that the text itself doesn't contain. */
  keywords: readonly string[];
  text: string;
  /**
   * An instruction given to the model next to the question whenever this entry is retrieved.
   * Small models follow a rule placed there far more reliably than one in the system prompt.
   */
  guidance?: string;
  /** Where the facts come from, for whoever maintains this file. */
  source: string;
}

const github = SOCIAL.find((s) => s.id === 'github');
const githubUrl = github?.href ?? '';
const githubName = githubUrl.replace(/^https?:\/\//, '');
const list = (items: readonly string[]) => items.join(', ');

/** The few facts the model always gets, whatever the question. */
export const PROFILE = [
  `Name: ${SITE.name} (the brand is "Averon Dev").`,
  `Roles: ${list(SITE.roles)}.`,
  `In Averon's words: "${SITE.description}"`,
  `Contact: email ${CONTACT.email}${githubUrl ? `; GitHub ${githubName}` : ''}. Averon lists no other contacts or accounts.`,
].join('\n');

/**
 * The contacts the site publishes, in one sentence. An answer the guard (../guard.ts) took a
 * made-up sentence out of ends with it, unless what's left already gives the email.
 */
export const CONTACT_LINE = `Averon's published contacts are email (${CONTACT.email})${githubUrl ? ` and GitHub (${githubName})` : ''}.`;

/**
 * The answer when nothing usable is left of the model's (the guard took out every sentence, as when
 * the 0.5B model only repeats its instructions): the facts on any well-known AI product the question
 * names, or the assistant's usual "the site doesn't say".
 */
export function fallbackAnswer(question: string): string {
  const products = AI_PRODUCTS.filter((p) => p.pattern.test(question));
  if (products.length) return products.map((p) => `${p.name} is ${p.kind} made by ${p.maker}.`).join(' ');
  return `The site doesn't say. You can ask Averon by email at ${CONTACT.email}.`;
}

// The experience timeline, oldest first, and how many years it spans up to now.
const startYear = (years: string) => Number(/\d{4}/.exec(years)?.[0]);
const roles = [...EXPERIENCE.items].sort((a, b) => startYear(a.years) - startYear(b.years));
const firstYear = roles.length ? startYear(roles[0].years) : NaN;
const yearsSince = Number.isFinite(firstYear) ? new Date().getFullYear() - firstYear : null;
// The level the timeline amounts to, stated outright so answers about seniority are consistent
// (the site is a test portfolio simulating a senior developer; edit the roles in site.ts and this follows).
const level = yearsSince === null ? null : yearsSince >= 5 ? 'senior-level' : yearsSince >= 3 ? 'mid-level' : 'early-career';
const roleLines = roles.map((r) => `${r.years.replace(/\s*–\s*/, ' to ')}: ${r.title} (${r.summary.replace(/\.$/, '')})`).join('; ');

// Each card's live products, as the site lists them: name and what it is.
/** "a, b and c" */
const and = (items: readonly string[]) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);
// One sentence per area, labelled with what its products are, naming them only: listing every
// product's summary as well, the model mixed them up ("The Good Batch, an AI-powered…") and left
// some out. What each one is comes from its own entry (PROJECT_ENTRIES) when it's asked about.
const projectLines = PROJECTS.items
  .map((area) => `${area.title} (${area.about}): ${and(area.projects.map((p) => p.name))}.`)
  .join(' ');
// The products' and areas' names, so a question naming one finds the entry.
const projectWords = [
  ...new Set(
    PROJECTS.items
      .flatMap((area) => [area.title, ...area.projects.map((p) => p.name)])
      .flatMap((name) => name.toLowerCase().split(/[^a-z0-9-]+/))
      .filter((word) => word.length > 2),
  ),
];

/** A name as lower-case words: "BPS Pro-Score" → bps, pro-score. */
const nameWords = (name: string) => name.toLowerCase().split(/[^a-z0-9-]+/).filter((word) => word.length > 1);
/** A site's address without the scheme or www: "zypact.vercel.app". */
const host = (url: string) => new URL(url).hostname.replace(/^www\./, '');

// One entry per live project, so a question about one ("what is Zypact?", "tell me about xDial AI")
// gets that project's own facts: what it is (from its own site: site.ts `summary` and `description`), Averon's part in
// it, its area and its address. They're found by the project's name and address only: questions
// about the projects in general, or about an area, go to the `projects` overview, which lists them
// all (so keep words like "project" and "work" out of these entries' keywords and title).
const PROJECT_ENTRIES: KnowledgeEntry[] = PROJECTS.items.flatMap((area) =>
  area.projects.map((project) => ({
    id: `project-${nameWords(project.name).join('-')}`,
    title: project.name,
    keywords: [...nameWords(project.name), host(project.url)],
    // "didn't build it from scratch" is Averon's own description, and gives "did Averon build X?"
    // a straight answer (without it the model opened with "Yes, Averon contributed…")
    text: `${project.name}: ${project.summary}. ${project.description} Averon didn't build it from scratch: Averon contributed to its core development, alongside the team that owns it. It's among the live products in the site's ${area.title} area, at ${host(project.url)}.`,
    guidance: 'Start by saying what the product does, then that Averon contributed to its core development.',
    source: `src/content/site.ts (PROJECTS: ${project.name}), described from the product's own site`,
  })),
);

export const KNOWLEDGE: readonly KnowledgeEntry[] = [
  {
    id: 'intro',
    title: 'Who Averon is',
    keywords: ['averon', 'who', 'introduce', 'introduction', 'yourself', 'about', 'bio', 'summary', 'overview', 'developer', 'engineer'],
    text: `${SITE.name} is an ${list(SITE.roles)}, presenting their work as Averon Dev. The site's tagline is "Building Intelligent Solutions for a Smarter Tomorrow." ${SITE.description}`,
    source: 'src/content/site.ts (SITE), hero copy',
  },
  {
    id: 'about',
    title: 'About Averon',
    keywords: ['about', 'passion', 'focus', 'mission', 'values', 'approach', 'interests', 'background'],
    text: "In the About section Averon writes: \"I'm a passionate AI engineer and full-stack developer, focused on creating innovative solutions that bridge technology and human potential, with expertise in modern web technologies, AI integration, and immersive digital experiences.\"",
    source: 'src/content/site.ts (ABOUT)',
  },
  {
    id: 'ai',
    title: 'AI engineering',
    keywords: ['ai', 'artificial', 'intelligence', 'llm', 'llms', 'chatbot', 'agent', 'agents', 'assistant', 'rag', 'retrieval', 'openai', 'claude', 'gpt', 'langchain', 'vector', 'prompt', 'generative'],
    text: 'Averon builds AI and LLM apps: assistants and agents on the OpenAI and Claude APIs, with retrieval over your own data through LangChain and vector search (RAG). AI tools Averon lists: Python, Claude, LangChain, Hugging Face.',
    source: 'GitHub profile README (BUILD.ai, SKILLS.ai); site.ts SKILLS',
  },
  {
    // General knowledge, not Averon's: without it, "what is ChatGPT?" found only Averon's own AI
    // facts and the model said Averon made ChatGPT. The list lives in ../guard.ts, which also takes
    // out any sentence that credits one of these to Averon.
    // Its text names no "Averon" and no "AI", so only questions naming a product retrieve it (with
    // them it came up for "Who is Averon?" too, and the model then said Averon builds nothing).
    id: 'ai-products',
    title: 'Well-known chatbots and language models, and who makes them',
    keywords: ['chatgpt', 'gpt', 'openai', 'claude', 'anthropic', 'gemini', 'bard', 'google', 'deepseek', 'llama', 'meta', 'qwen', 'alibaba', 'mistral', 'copilot', 'microsoft', 'grok', 'xai'],
    text: AI_PRODUCTS.map((p) => `${p.name} is ${p.kind} made by ${p.maker}.`).join(' '),
    // Kept to one plain instruction: the 0.5B model copied longer guidance into its answers word for
    // word. Never crediting Averon is a system-prompt rule, and ../guard.ts enforces it.
    guidance: 'Say what the product is and which company makes it.',
    source: 'general knowledge, December 2026 (AI_PRODUCTS in src/lib/assistant/guard.ts)',
  },
  {
    id: 'ml',
    title: 'Machine learning and data',
    keywords: ['machine', 'learning', 'ml', 'deep', 'neural', 'training', 'train', 'fine-tuning', 'finetune', 'model', 'models', 'data', 'science', 'pytorch', 'tensorflow', 'pandas', 'numpy', 'scikit-learn', 'sklearn', 'jupyter'],
    text: 'Averon works on machine learning: training and fine-tuning models in PyTorch and TensorFlow, and exploring data with pandas, NumPy and scikit-learn in Jupyter.',
    source: 'GitHub profile README (BUILD.ml, SKILLS.ai)',
  },
  {
    id: 'web',
    title: 'Full-stack web development',
    keywords: ['web', 'website', 'websites', 'frontend', 'front-end', 'backend', 'back-end', 'full-stack', 'fullstack', 'react', 'nextjs', 'next', 'typescript', 'javascript', 'node', 'nodejs', 'tailwind', 'html', 'css', 'database', 'api', 'postgresql', 'mongodb', 'docker'],
    text: 'Averon builds fast, accessible web products end to end: React and Next.js interfaces in TypeScript, Node.js behind them, and Tailwind CSS for the look. Other web and backend tools on the site: JavaScript, HTML, CSS, PostgreSQL, MongoDB and Docker.',
    source: 'GitHub profile README (BUILD.web, SKILLS.web); site.ts SKILLS',
  },
  {
    id: 'mobile',
    title: 'Mobile app development',
    keywords: ['mobile', 'app', 'apps', 'ios', 'android', 'iphone', 'phone', 'flutter', 'dart', 'react-native', 'native', 'swift', 'kotlin', 'cross-platform'],
    text: 'Averon builds mobile apps: cross-platform apps in Flutter (Dart) and React Native, and native iOS and Android apps in Swift and Kotlin.',
    source: 'GitHub profile README (BUILD.mobile, SKILLS.mobile)',
  },
  {
    id: '3d',
    title: '3D, WebGL and motion',
    keywords: ['3d', 'three', 'threejs', 'webgl', 'webgpu', 'glsl', 'shader', 'shaders', 'gsap', 'animation', 'motion', 'graphics', 'immersive', 'creative'],
    text: 'Averon makes real-time 3D for the web with Three.js, hand-written WebGL (GLSL) shaders and GSAP motion, like the scenes on this portfolio site.',
    source: 'GitHub profile README (BUILD.3d, SKILLS.motion)',
  },
  {
    id: 'cloud',
    title: 'Cloud and tools',
    keywords: ['cloud', 'deploy', 'deployment', 'hosting', 'devops', 'vercel', 'cloudflare', 'workers', 'edge', 'git', 'github', 'vscode', 'tools', 'workflow'],
    text: 'Averon ships web apps to Vercel and to Cloudflare Workers at the edge, with Git and GitHub behind every release, and works in VS Code.',
    source: 'GitHub profile README (BUILD.ship, SKILLS.cloud)',
  },
  {
    id: 'skills',
    title: 'Full list of skills and technologies',
    keywords: ['skills', 'skill', 'stack', 'tech', 'technologies', 'technology', 'tools', 'languages', 'frameworks', 'toolkit', 'know', 'use', 'expertise'],
    text: `Technologies on the site's Skills section: ${list([...SKILLS.items, ...SKILLS.more].map((s) => s.name))}. Also listed in Averon's GitHub profile: Claude, scikit-learn, pandas, NumPy, Jupyter, HTML, CSS, Flutter, Dart, Swift, Kotlin, WebGL, Vercel, Git, GitHub and VS Code.`,
    source: 'site.ts SKILLS; GitHub profile README (SKILLS)',
  },
  {
    id: 'experience',
    title: 'Experience',
    keywords: ['experience', 'experienced', 'history', 'career', 'role', 'roles', 'job', 'jobs', 'position', 'years', 'senior', 'seniority', 'background', 'timeline', 'journey', 'professional', 'level', 'long', 'resume', 'cv'],
    text: `${yearsSince ? `Averon has ${yearsSince} years of experience as a developer (since ${firstYear}), which makes Averon a ${level} developer. ` : ''}The roles in the Experience section ("${EXPERIENCE.eyebrow}"), from first to latest: ${roleLines}.`,
    source: 'src/content/site.ts (EXPERIENCE)',
  },
  {
    id: 'projects',
    title: 'Projects: live products Averon contributed to',
    keywords: ['projects', 'project', 'portfolio', 'work', 'worked', 'built', 'building', 'showcase', 'examples', 'case', 'live', 'products', 'product', 'apps', 'contributed', 'contribution', 'shipped', 'ecommerce', 'e-commerce', 'store', 'shop', 'ride-hailing', 'taxi', ...projectWords],
    text: `The Projects section, "${PROJECTS.lead} ${PROJECTS.accent}", shows ${PROJECTS.items.length} areas of Averon's work; each card opens the live products in that area, and the "${PROJECTS.cta}" button shows them all in one carousel. Averon worked on the core development of each product, alongside the team that owns it; Averon didn't build them from scratch and doesn't own them. ${projectLines} Separately, this assistant, Averon AI, is a working experiment on the site that Averon made.`,
    // without "list", the model answered "what projects has Averon worked on?" vaguely, naming none;
    // naming the areas' count keeps it from stopping partway
    guidance: `Name the ${PROJECTS.items.length} areas and the products in each, and say Averon contributed to their core development.`,
    source: 'src/content/site.ts (PROJECTS)',
  },
  {
    id: 'site',
    title: 'How this portfolio site is built',
    keywords: ['site', 'website', 'portfolio', 'built', 'made', 'stack', 'source', 'code', 'nextjs', 'react', 'hero', 'earth', 'cube', 'loading', 'cloudflare'],
    text: "This portfolio is built with Next.js and React in TypeScript, styled with CSS Modules. The hero's Earth and holographic AI cube are hand-written WebGL shaders with no 3D library. The About section's glass-cube scene uses three.js with React Three Fiber. GSAP drives motion, and a custom loading screen tracks real download progress. The site is fully static and runs on Cloudflare Workers through OpenNext.",
    source: 'this repository (package.json, src/lib/hero, src/components/about-scene, open-next.config.ts)',
  },
  {
    id: 'assistant',
    title: 'About Averon AI (this assistant)',
    keywords: ['you', 'yourself', 'assistant', 'bot', 'chatbot', 'ai', 'model', 'llm', 'qwen', 'webllm', 'webgpu', 'local', 'browser', 'offline', 'how', 'work', 'character', 'robot', 'avatar', 'voice', 'privacy'],
    text: "Averon AI is an experiment on this site: an open-source language model (Qwen2.5 Instruct from Alibaba's Qwen team, Apache-2.0 licence) running inside the visitor's own browser through WebLLM and WebGPU, with no cloud AI service and no API keys. Before each answer it searches a small local knowledge base about Averon (BM25 keyword retrieval). Its 3D character is drawn with three.js and React Three Fiber, and voice uses the browser's built-in speech features.",
    guidance: 'If the question is about you, Averon AI, explain how you work, speaking as yourself.',
    source: 'this assistant (src/lib/assistant)',
  },
  {
    id: 'privacy',
    title: 'Privacy of this assistant',
    keywords: ['privacy', 'private', 'data', 'stored', 'store', 'save', 'saved', 'tracking', 'track', 'collect', 'secure', 'security', 'microphone', 'mic', 'audio', 'download', 'cache', 'delete'],
    text: "Conversations with Averon AI stay in the browser tab's memory and are never sent to an AI provider; closing or clearing the chat removes them. The model's files are downloaded once from Hugging Face (and its GPU code from GitHub) and cached by the browser, and can be deleted from the assistant's settings. Voice input uses the browser's speech recognition, which in some browsers (Chrome, for example) sends audio to the browser maker's servers.",
    source: 'this assistant (src/lib/assistant)',
  },
  {
    id: 'github',
    title: 'GitHub and code',
    keywords: ['github', 'repo', 'repos', 'repository', 'repositories', 'code', 'source', 'open-source', 'commits', 'stars', 'followers', 'profile', 'analyze', 'analyse', 'link', 'url', 'website', 'browse', 'internet', 'online', 'live'],
    text: `Averon AI runs offline in the browser, so it can't open GitHub, anyone's profile, links or any website. This site doesn't list Averon's repositories, so their names and how many there are aren't known here; Averon's GitHub profile shows them: ${githubUrl || 'linked in the footer'}.`,
    guidance: `If asked to open, check or analyze any profile, link or website (someone else's included), start with "I can't open websites or GitHub profiles: I run offline in your browser." If asked about Averon's repositories, start with "This site doesn't list Averon's repositories." Never state a number of repositories, stars or followers. Write out the link ${githubUrl || 'from the footer'} in full.`,
    source: 'src/content/site.ts (SOCIAL)',
  },
  {
    id: 'contact',
    title: 'Contact and collaboration',
    keywords: ['contact', 'email', 'mail', 'reach', 'hire', 'hiring', 'collaborate', 'collaboration', 'work', 'together', 'freelance', 'project', 'inquiry', 'message', 'touch', 'talk', 'github', 'social', 'connect'],
    text: `To get in touch, email Averon at ${CONTACT.email}${githubUrl ? ` or find Averon on GitHub at ${githubName}` : ''}; these are the only contacts the site lists. The site's Get In Touch section says: "${CONTACT.body}" Email is the way to ask about collaboration, projects or hiring.`,
    guidance: "Give only the email and GitHub as ways to reach Averon. Averon's availability isn't published: don't say Averon is or isn't available, just point to email.",
    source: 'src/content/site.ts (CONTACT, SOCIAL)',
  },
  {
    // Keywords only steer retrieval and are never shown to the model, so naming networks here is
    // safe; the text and guidance don't, because small models copy names from their facts.
    id: 'social',
    title: 'Social media',
    keywords: ['social', 'socials', 'media', 'linkedin', 'twitter', 'tweet', 'tweets', 'instagram', 'facebook', 'youtube', 'tiktok', 'discord', 'follow', 'account', 'accounts', 'handle'],
    text: `${CONTACT_LINE} The site lists no social media accounts besides GitHub.`,
    guidance: `If the question is about social media or any account other than GitHub, start with "Averon's published contacts are email and GitHub", give both, and name no other site or network.`,
    source: 'src/content/site.ts (CONTACT, SOCIAL: GitHub is the only account listed)',
  },
  {
    id: 'unknowns',
    title: 'Not published yet',
    keywords: ['employer', 'employers', 'company', 'companies', 'clients', 'client', 'education', 'degree', 'university', 'school', 'studied', 'certification', 'certifications', 'rate', 'rates', 'price', 'pricing', 'cost', 'available', 'availability', 'hire', 'freelance', 'location', 'based', 'age', 'awards', 'achievements', 'salary', 'timezone'],
    text: `Apart from the live products in the Projects section, the site doesn't name the companies or clients Averon has worked with, and it doesn't say whether Averon worked on those products as an employee, a contractor or a freelancer. It doesn't mention education, certifications or awards, and Averon's rates, availability and location aren't published. The résumé download isn't available yet. Averon answers these by email at ${CONTACT.email}.`,
    guidance: "If the question asks whether Averon worked or studied somewhere specific, or about clients, education, rates, availability or hiring: start the answer with \"The site doesn't say\", never with yes or no, and suggest emailing Averon.",
    source: 'src/content/site.ts (EXPERIENCE names no companies; no education, rates or location anywhere)',
  },
  ...PROJECT_ENTRIES,
];
