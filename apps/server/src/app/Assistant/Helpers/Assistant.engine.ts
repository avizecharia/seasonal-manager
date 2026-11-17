export interface AssistantHistoryItem {
  role: 'user' | 'assistant';
  content: string;
}

/** The part that produces answers. Nothing is connected yet, so the default engine is disabled. */
export interface AssistantEngine {
  isEnabled(): boolean;
  reply(history: AssistantHistoryItem[]): Promise<string>;
}

export const ASSISTANT_ENGINE = Symbol('ASSISTANT_ENGINE');

export class DisabledAssistantEngine implements AssistantEngine {
  isEnabled() { return false; }
  async reply(): Promise<string> { throw new Error('assistant engine is not connected'); }
}
