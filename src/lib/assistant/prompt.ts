/**
 * Turns the conversation into the messages the model sees.
 *
 * Layout: one fixed system prompt, the last few exchanges as plain questions and answers, then the
 * new question with the facts retrieval found for it. Only the new question carries facts, and
 * only a few earlier exchanges are shown: small models otherwise copy earlier answers and mix up
 * old facts with new ones (tested: a whole earlier answer came back word for word). The price is
 * that the model re-reads the short prompt each turn rather than continuing a cached conversation.
 */
import { CONTEXT_BUDGET, HISTORY_TURNS, systemPrompt } from './config';
import { PROFILE } from './knowledge/documents';
import type { Hit } from './knowledge/retrieval';

export interface ModelMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/** A question as the visitor asked it, and the answer the model gave. */
export interface ModelTurn {
  user: string;
  assistant: string;
}

/**
 * A rough token count, on the safe side: Qwen's tokenizer averages about four characters per token
 * for English prose, less for code and other languages.
 */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 3.2) + 4;
}

/**
 * The question with the facts retrieval found for it (and their guidance for the model, placed
 * right before the question where small models heed it), or the bare question if none matched.
 */
export function questionWithFacts(question: string, hits: readonly Hit[]): string {
  if (hits.length === 0) return question.trim();
  const facts = hits.map((h) => `- ${h.entry.title}: ${h.entry.text}`).join('\n');
  const guidance = hits.flatMap((h) => (h.entry.guidance ? [`- ${h.entry.guidance}`] : [])).join('\n');
  return `Facts from Averon's portfolio:\n${facts}\n\n${guidance ? `Guidance:\n${guidance}\n\n` : ''}Question: ${question.trim()}`;
}

export function buildSystemPrompt(modelLabel: string): string {
  return systemPrompt({ model: modelLabel, profile: PROFILE });
}

/**
 * The messages for the next answer: the system prompt, the last few exchanges that fit (newest
 * kept), and the new question with its facts.
 */
export function buildMessages(system: string, history: readonly ModelTurn[], question: string): ModelMessage[] {
  let budget = CONTEXT_BUDGET.window - CONTEXT_BUDGET.reply - estimateTokens(system) - estimateTokens(question);
  const kept: ModelTurn[] = [];
  for (let i = history.length - 1; i >= Math.max(0, history.length - HISTORY_TURNS); i--) {
    const cost = estimateTokens(history[i].user) + estimateTokens(history[i].assistant);
    if (cost > budget) break;
    budget -= cost;
    kept.unshift(history[i]);
  }
  const messages: ModelMessage[] = [{ role: 'system', content: system }];
  for (const turn of kept) messages.push({ role: 'user', content: turn.user }, { role: 'assistant', content: turn.assistant });
  messages.push({ role: 'user', content: question });
  return messages;
}
