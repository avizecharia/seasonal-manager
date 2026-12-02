import {proposalScopeLock} from "../Service/Proposal.lock";
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { currentUserId } from '../../Shared/Tenant/Tenant.helpers';
import { AssistantConversationEntity, AssistantMessageEntity } from '../Assistant.entities';
import { MAX_CONVERSATIONS_LISTED, MAX_MESSAGES_LISTED } from '../Helpers/Assistant.helpers';

export class ClaimLostError extends Error {}

@Injectable()
export class AssistantDal {
  constructor(
    @InjectRepository(AssistantConversationEntity) private readonly conversations: Repository<AssistantConversationEntity>,
    @InjectRepository(AssistantMessageEntity) private readonly messages: Repository<AssistantMessageEntity>,
    private readonly ds: DataSource,
  ) {}

  /** Only conversations that have at least one message, newest first. The
   * supplier/purchase lanes are included so a saved (or staged) lane can be
   * reopened from the list after a reload; opening dispatches by kind. */
  listConversations() {
    return this.conversations
      .createQueryBuilder('c')
      .where('c."userId" = :userId', { userId: currentUserId() })
      .andWhere("c.kind IN ('assistant','order_proposal','customer_proposal','supplier_proposal','purchase_proposal')")
      .andWhere('EXISTS (SELECT 1 FROM assistant_message m WHERE m."conversationId" = c.id)')
      .orderBy('c."updatedAt"', 'DESC')
      .addOrderBy('c.id', 'DESC')
      .limit(MAX_CONVERSATIONS_LISTED)
      .getMany();
  }

  async actionConversationIds(ids:number[]):Promise<number[]> {
    if(!ids.length)return [];
    const rows=await this.ds.query('SELECT DISTINCT conversation FROM assistant_action_context WHERE owner=$1 AND conversation=ANY($2::int[]) UNION SELECT DISTINCT conversation FROM assistant_action_review WHERE owner=$1 AND conversation=ANY($2::int[])',[currentUserId(),ids]);return rows.map((r:{conversation:number})=>r.conversation);
  }

  findConversation(id: number) {
    return this.conversations.findOneBy({ id, userId: currentUserId() });
  }

  createConversation(title: string, now: number) {
    return this.conversations.save(this.conversations.create({ userId: currentUserId(), title, createdAt: now, updatedAt: now }));
  }

  async renameConversation(id: number, title: string) {
    const res = await this.conversations.update({ id, userId: currentUserId(), kind: In(['assistant', 'order_proposal', 'customer_proposal']) }, { title });
    return (res.affected ?? 0) > 0;
  }

  async deleteConversation(id: number) {
    return this.ds.transaction(async m=>{
      await proposalScopeLock(m,currentUserId(),id);
      const conversation=await m.findOne(AssistantConversationEntity,{where:{id,userId:currentUserId(),kind:In(['assistant','order_proposal','customer_proposal','supplier_proposal','purchase_proposal'])},lock:{mode:'pessimistic_write'}});
      if(!conversation)return false;
      await m.query("UPDATE assistant_confirmation SET expires=0,manifest='{}'::jsonb WHERE owner=$1 AND conversation=$2 AND receipt IS NULL",[currentUserId(),id]);
      const res=await m.delete(AssistantConversationEntity,{id,userId:currentUserId()});return (res.affected??0)>0;
    });
  }

  /** Oldest first, the newest MAX_MESSAGES_LISTED messages. */
  async listMessages(conversationId: number) {
    const rows = await this.messages.find({ where: { conversationId, userId: currentUserId() }, order: { id: 'DESC' }, take: MAX_MESSAGES_LISTED });
    return rows.reverse();
  }

  async recentMessages(conversationId: number, take: number) {
    const rows = await this.messages.find({ where: { conversationId, userId: currentUserId() }, order: { id: 'DESC' }, take });
    return rows.reverse();
  }

  findTurn(conversationId: number, clientMessageId: string) {
    return this.messages.find({ where: { conversationId, clientMessageId, userId: currentUserId() }, order: { id: 'ASC' } });
  }

  /** True when this caller now owns the turn. A claim older than staleMs (crashed or stalled request) is taken over with a new owner token. */
  async claimTurn(conversationId: number, clientMessageId: string, owner: string, now: number, staleMs: number): Promise<boolean> {
    const userId = currentUserId();
    const rows = await this.ds.query(
      `INSERT INTO assistant_turn_claim ("conversationId", "clientMessageId", "userId", "claimedAt", "ownerToken") VALUES ($1, $2, $3, $4, $6)
       ON CONFLICT ("conversationId", "clientMessageId") DO UPDATE SET "claimedAt" = EXCLUDED."claimedAt", "ownerToken" = EXCLUDED."ownerToken"
       WHERE assistant_turn_claim."claimedAt" < $5 AND assistant_turn_claim."userId" = EXCLUDED."userId"
       RETURNING "clientMessageId"`,
      [conversationId, clientMessageId, userId, now, now - staleMs, owner],
    );
    return rows.length > 0;
  }

  /** Keeps a long engine call owned. False means the claim was taken over and this request must not save anything. */
  async heartbeat(conversationId: number, clientMessageId: string, owner: string, now: number): Promise<boolean> {
    const rows = await this.ds.query(
      'UPDATE assistant_turn_claim SET "claimedAt" = $1 WHERE "conversationId" = $2 AND "clientMessageId" = $3 AND "ownerToken" = $4 AND "userId" = $5 RETURNING "clientMessageId"',
      [now, conversationId, clientMessageId, owner, currentUserId()],
    );
    return rows.length > 0;
  }

  async releaseTurn(conversationId: number, clientMessageId: string, owner: string) {
    await this.ds.query('DELETE FROM assistant_turn_claim WHERE "conversationId" = $1 AND "clientMessageId" = $2 AND "ownerToken" = $3 AND "userId" = $4', [conversationId, clientMessageId, owner, currentUserId()]);
  }

  /** Both messages of a turn and the conversation update are written together or not at all. */
  saveTurn(conversationId: number, clientMessageId: string, owner: string, userText: string, assistantText: string, now: number, title?: string, providerText?: string) {
    const userId = currentUserId();
    return this.ds.transaction(async (m) => {
      await proposalScopeLock(m,userId,conversationId);
      const conversation=await m.findOne(AssistantConversationEntity,{where:{id:conversationId,userId,kind:'assistant'},lock:{mode:'pessimistic_write'}});
      if(!conversation)throw new ClaimLostError();
      // Fence: only the current owner may save. A request that was taken over after a stall loses here.
      const owned = await m.query('SELECT 1 FROM assistant_turn_claim WHERE "conversationId" = $1 AND "clientMessageId" = $2 AND "ownerToken" = $3 AND "userId" = $4 FOR UPDATE', [conversationId, clientMessageId, owner, userId]);
      if (owned.length === 0) throw new ClaimLostError();
      const user = await m.save(AssistantMessageEntity, m.create(AssistantMessageEntity, { userId, conversationId, role: 'user', content: userText, providerContent: null, clientMessageId, createdAt: now }));
      const assistant = await m.save(AssistantMessageEntity, m.create(AssistantMessageEntity, { userId, conversationId, role: 'assistant', content: assistantText, providerContent: providerText ?? assistantText, clientMessageId, createdAt: now + 1 }));
      await m.update(AssistantConversationEntity, { id: conversationId, userId }, title === undefined ? { updatedAt: now } : { updatedAt: now, title });
      return { user, assistant };
    });
  }
}
