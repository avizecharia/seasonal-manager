export interface AssistantHistoryItem {
  role: 'user' | 'assistant';
  content: string;
}

/** Who is asking and about which conversation. Lets an engine refuse anyone it was not switched on for. */
export interface AssistantCallContext {
  userId: number;
  conversationId?: number;
  /** Epoch ms the conversation was created. Absent when only the user is known (the status check). */
  conversationCreatedAt?: number;
  /** A hint only; never an authorization. */
  currentSeasonId?: number;
}

/** A refusal with a stable code and a Hebrew message the user can read. */
export class AssistantRefusal extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}

/** An answer for the screen and its copy for the model's later context (data values replaced by markers). */
export interface AssistantAnswer {
  text: string;
  providerText: string;
}

/** The part that produces answers. Nothing is connected unless the Groq engine is switched on, so the default is disabled. */
export interface AssistantEngine {
  isEnabled(ctx?: AssistantCallContext): boolean;
  available?(ctx:AssistantCallContext):Promise<boolean>;
  /** Explicit provider-free path. Absence never permits a legacy fallback. */
  replyLocal?(history: AssistantHistoryItem[], ctx: AssistantCallContext): Promise<string | AssistantAnswer>;
  reply(history: AssistantHistoryItem[], ctx?: AssistantCallContext): Promise<string | AssistantAnswer>;
}

export const ASSISTANT_ENGINE = Symbol('ASSISTANT_ENGINE');

export class DisabledAssistantEngine implements AssistantEngine {
  isEnabled() { return false; }
  async reply(): Promise<string> { throw new Error('assistant engine is not connected'); }
}
