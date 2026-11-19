import { AssistantConversation, AssistantMessage, ASSISTANT_MAX_TITLE_LENGTH, isAssistantConversationKind } from '@seasonal-manager/shared-types';
import { AssistantConversationEntity, AssistantMessageEntity } from '../Assistant.entities';

export const toConversation = ({ id, title, createdAt, updatedAt, kind }: AssistantConversationEntity): AssistantConversation => {
  if (!isAssistantConversationKind(kind)) throw new Error('unsupported_conversation_kind');
  return { id, title, createdAt, updatedAt, kind };
};

export const toMessage = ({ id, conversationId, role, content, createdAt }: AssistantMessageEntity): AssistantMessage => ({ id, conversationId, role, content, createdAt });

export const titleFrom = (text: string): string => {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length <= ASSISTANT_MAX_TITLE_LENGTH ? line : `${line.slice(0, ASSISTANT_MAX_TITLE_LENGTH - 1)}…`;
};

export const HISTORY_WINDOW = 20;
export const MAX_CONVERSATIONS_LISTED = 100;
export const MAX_MESSAGES_LISTED = 200;
export const CLAIM_STALE_MS = 90_000;
