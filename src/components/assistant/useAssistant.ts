'use client';

import { useSyncExternalStore } from 'react';
import { assistant, INITIAL_STATE, type AssistantState } from '@/lib/assistant/store';

/** The assistant's state, re-rendering on every change. */
export function useAssistant(): AssistantState {
  return useSyncExternalStore(assistant.subscribe, assistant.getState, () => INITIAL_STATE);
}
