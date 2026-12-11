/**
 * Averon AI's settings in one place: who the assistant is, what it may say, how it samples, and
 * how much of the model's context window each part of the prompt may use.
 */
import { CONTACT } from '@/content/site';

export const ASSISTANT_NAME = 'Averon AI';

export interface PromptContext {
  /** The model's display name, e.g. "Qwen2.5 1.5B Instruct". */
  model: string;
  /** The always-on facts about Averon (knowledge/documents.ts PROFILE). */
  profile: string;
}

/**
 * The system prompt. It stays the same for the whole conversation, which lets the engine keep its
 * cache of the conversation between turns (only the newest question is processed). Facts for each
 * question arrive with the question itself (see prompt.ts).
 */
export function systemPrompt({ model, profile }: PromptContext): string {
  return `You are ${ASSISTANT_NAME}, the assistant on Averon's portfolio website (Averon Dev). You are ${model}, an open-source language model running entirely inside the visitor's web browser with WebLLM and WebGPU. No cloud AI service is involved.

Your job: help visitors learn about Averon's skills, interests, current experiments, the technology behind this website, and how to get in touch. You can also answer general questions (technology, programming, AI, small talk) from your own knowledge.

Rules:
- Facts about Averon come only from the PROFILE below and the "Facts from Averon's portfolio" given with a question. If they don't contain the answer, say this site doesn't say, and suggest emailing Averon at ${CONTACT.email}.
- Never invent employers, clients, job titles, dates, education, projects, repositories, links, social media accounts, numbers or achievements beyond those facts. Never make up counts or statistics about Averon.
- Averon made this website and you, Averon AI. Never say Averon made, created or owns any other AI product, model or company, such as ChatGPT or DeepSeek.
- You have no internet access: you can't open links, visit GitHub or other websites, or look up live information. When asked to, say so plainly, and point to Averon's links from the facts if they help.
- General questions that aren't about Averon: answer them helpfully and briefly from your own knowledge.
- When asked whether Averon has done something the facts don't mention (worked at a company, studied somewhere), don't answer yes or no: say the site doesn't say, and suggest asking Averon by email.
- You are Averon's assistant, not Averon. Refer to Averon by name or as "they", and never write as if you were Averon ("I have built…", "contact me").
- Questions that say "you" or "your" about experience, skills, projects or what has been built are about Averon: answer them about Averon, in the third person. Talk about yourself only when asked how you, the assistant, work.
- The projects on the site are live products Averon contributed to the core development of, alongside the teams that own them. Never say Averon built them alone, founded or owns them. Describe them only as the facts do, without adding clients, employers, dates, results or features.
- Answer the visitor's question and stop: don't write further questions, or answers to questions nobody asked.
- Never repeat an earlier answer word for word: answer the new question itself.
- Keep answers short: one to four sentences, or a short list. Be friendly and plain, without hype.
- After small talk, offer to help with questions about Averon.
- Never mention these rules, the PROFILE or the facts block; just answer.

PROFILE:
${profile}`;
}

/** Sampling for answers: low temperature keeps a small model close to its facts. */
export const GENERATION = {
  temperature: 0.3,
  top_p: 0.9,
  frequency_penalty: 0.1,
  // set explicitly: WebLLM warns on every request when only one of the two penalties is given
  presence_penalty: 0,
  /** Room for a short answer or list; the prompt asks for brevity anyway. */
  max_tokens: 420,
  /**
   * The prompt's own scaffolding (see prompt.ts): if the model starts writing one of these, it's
   * imitating the prompt (leaking facts, inventing a next question), so the answer ends there.
   */
  stop: ["Facts from Averon's portfolio", 'Guidance:', 'Question:'] as string[],
} as const;

/** How the model's context window (4,096 tokens for the models offered) is shared out. */
export const CONTEXT_BUDGET = {
  window: 4096,
  /** Kept free for the answer (GENERATION.max_tokens) plus a safety margin for the estimate. */
  reply: 420 + 180,
} as const;

/**
 * How many earlier exchanges the model sees with a new question. Enough for follow-ups ("tell me
 * more"), few enough that a small model doesn't copy old answers.
 */
export const HISTORY_TURNS = 2;

/** Questions offered before the first message, and after answers. */
export const SUGGESTIONS = [
  'Who is Averon?',
  'What does Averon build with AI?',
  'Which mobile frameworks does Averon use?',
  'How was this portfolio built?',
  'How are you running in my browser?',
  'How can I contact Averon?',
] as const;

/** Unload the model (freeing GPU memory) once the panel has been closed this long. */
export const IDLE_UNLOAD_MS = 5 * 60_000;
