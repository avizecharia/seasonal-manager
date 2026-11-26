import { randomUUID } from 'node:crypto';
import { ConflictException, Inject, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import {
  ASSISTANT_DISABLED_CODE, AssistantConversation, AssistantMessage, AssistantStatus, AssistantTurn,
  CreateConversationInput, RenameConversationInput, SendAssistantMessageInput,
} from '@seasonal-manager/shared-types';
import { AssistantDal, ClaimLostError } from '../Dal/Assistant.dal';
import { currentUserId } from '../../Shared/Tenant/Tenant.helpers';
import { ASSISTANT_ENGINE, AssistantEngine, AssistantRefusal } from '../Helpers/Assistant.engine';
import { OLD_ANSWER_STUB } from '../Helpers/Assistant.compose';
import { CLAIM_STALE_MS, HISTORY_WINDOW, titleFrom, toConversation, toMessage } from '../Helpers/Assistant.helpers';

const NOT_FOUND = 'השיחה לא נמצאה';
const isUniqueViolation = (e: unknown) => (e as { code?: string; driverError?: { code?: string } })?.code === '23505' || (e as { driverError?: { code?: string } })?.driverError?.code === '23505';

@Injectable()
export class AssistantService {
  constructor(private readonly dal: AssistantDal, @Inject(ASSISTANT_ENGINE) private readonly engine: AssistantEngine) {}

  async status(): Promise<AssistantStatus> {
    const ctx={userId:currentUserId()};return { enabled: this.engine.available?await this.engine.available(ctx):this.engine.isEnabled(ctx) };
  }

  async listConversations(): Promise<AssistantConversation[]> {
    const rows=await this.dal.listConversations();const actions=new Set(await this.dal.actionConversationIds(rows.map(r=>r.id)));return rows.map(r=>({...toConversation(r),...(actions.has(r.id)?{actionMode:true}:{})}));
  }

  async createConversation({ title }: CreateConversationInput): Promise<AssistantConversation> {
    return toConversation(await this.dal.createConversation(titleFrom(title ?? ''), Date.now()));
  }

  async rename(id: number, { title }: RenameConversationInput): Promise<void> {
    if (!(await this.dal.renameConversation(id, titleFrom(title)))) throw new NotFoundException(NOT_FOUND);
  }

  async remove(id: number): Promise<void> {
    if (!(await this.dal.deleteConversation(id))) throw new NotFoundException(NOT_FOUND);
  }

  async listMessages(conversationId: number): Promise<AssistantMessage[]> {
    await this.ownGenericConversation(conversationId);
    return (await this.dal.listMessages(conversationId)).map(toMessage);
  }

  /**
   * One turn = the user's message plus the assistant's reply. Nothing is stored unless the engine answered,
   * so a failed send leaves no half conversation and the client can retry with the same clientMessageId.
   */
  async sendLocal(conversationId:number,body:SendAssistantMessageInput){return this.send(conversationId,body,true);}
  async send(conversationId: number, { clientMessageId, content, currentSeasonId }: SendAssistantMessageInput, localOnly=false): Promise<AssistantTurn> {
    const userId = currentUserId();
    const conversation = await this.ownGenericConversation(conversationId);
    if (!this.engine.isEnabled({ userId })) {
      throw new ServiceUnavailableException({ code: ASSISTANT_DISABLED_CODE, message: 'העוזר עדיין לא מחובר' });
    }
    const ctx = { userId, conversationId, conversationCreatedAt: conversation.createdAt, currentSeasonId };
    if (!this.engine.isEnabled(ctx)) {
      throw new ServiceUnavailableException({ code: ASSISTANT_DISABLED_CODE, message: 'העוזר עדיין לא מחובר' });
    }
    const existing = await this.dal.findTurn(conversationId, clientMessageId);
    if (existing.length === 2) return this.asTurn(existing);

    const owner = randomUUID();
    if (!(await this.dal.claimTurn(conversationId, clientMessageId, owner, Date.now(), CLAIM_STALE_MS))) {
      // Another request owns this turn. If it already finished, return its result; otherwise ask the client to retry shortly.
      const done = await this.dal.findTurn(conversationId, clientMessageId);
      if (done.length === 2) return this.asTurn(done);
      throw new ConflictException({ code: 'assistant_busy', message: 'ההודעה כבר בטיפול. נסה שוב בעוד רגע' });
    }
    const beat = setInterval(() => void this.dal.heartbeat(conversationId, clientMessageId, owner, Date.now()).catch(() => undefined), CLAIM_STALE_MS / 3);
    try {
      const again = await this.dal.findTurn(conversationId, clientMessageId);
      if (again.length === 2) return this.asTurn(again);
      const text = content.trim();
      // The model only gets its own earlier answers in their marker form. Older rows without one are replaced by a stub.
      const history = (await this.dal.recentMessages(conversationId, HISTORY_WINDOW)).map(({ role, content: c, providerContent }) => ({ role, content: role === 'assistant' ? (providerContent ?? OLD_ANSWER_STUB) : c }));
      let answer: string;
      let providerText: string | undefined;
      try {
        if(localOnly&&!this.engine.replyLocal)throw new AssistantRefusal('assistant_disabled','קריאת הנתונים המקומית אינה פעילה');
        const out = localOnly?await this.engine.replyLocal!([...history,{role:'user',content:text}],ctx):await this.engine.reply([...history, { role: 'user', content: text }], ctx);
        answer = (typeof out === 'string' ? out : out.text).trim();
        providerText = typeof out === 'string' ? undefined : out.providerText;
        if (!answer) throw new Error('empty answer');
      } catch (e) {
        if (e instanceof AssistantRefusal) throw new ServiceUnavailableException({ code: e.code, message: e.message });
        throw new ServiceUnavailableException({ code: 'assistant_failed', message: 'העוזר לא הצליח לענות. ההודעה לא נשמרה, אפשר לנסות שוב' });
      }
      try {
        const saved = await this.dal.saveTurn(conversationId, clientMessageId, owner, text, answer, Date.now(), conversation.title ? undefined : titleFrom(text), providerText);
        return { user: toMessage(saved.user), assistant: toMessage(saved.assistant) };
      } catch (e) {
        if (e instanceof ClaimLostError) throw new ConflictException({ code: 'assistant_busy', message: 'ההודעה כבר בטיפול. נסה שוב בעוד רגע' });
        if (!isUniqueViolation(e)) throw e;
        const raced = await this.dal.findTurn(conversationId, clientMessageId);
        if (raced.length === 2) return this.asTurn(raced);
        throw e;
      }
    } finally {
      clearInterval(beat);
      await this.dal.releaseTurn(conversationId, clientMessageId, owner).catch(() => undefined);
    }
  }

  private asTurn(rows: { role: string }[]): AssistantTurn {
    const entities = rows as Parameters<typeof toMessage>[0][];
    return { user: toMessage(entities.find((r) => r.role === 'user') as Parameters<typeof toMessage>[0]), assistant: toMessage(entities.find((r) => r.role === 'assistant') as Parameters<typeof toMessage>[0]) };
  }

  private async ownGenericConversation(id: number) {
    const found = await this.dal.findConversation(id);
    if (!found || found.kind !== 'assistant') throw new NotFoundException(NOT_FOUND);
    return found;
  }
}
