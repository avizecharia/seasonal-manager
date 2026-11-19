import {
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { DataSource, EntityManager } from "typeorm";
import { randomUUID } from "crypto";
import {
  SendProposalInput,
  ProposalSnapshot,
  ChatOrderProposal,
} from "@seasonal-manager/shared-types";
import { currentUserId } from "../../Shared/Tenant/Tenant.helpers";
import {
  AssistantConversationEntity,
  AssistantMessageEntity,
} from "../Assistant.entities";
import { toMessage, toConversation } from "../Helpers/Assistant.helpers";
import {
  applyProposalMessage,
  newProposal,
  proposalPreview,
  ProposalContext,
} from "../Helpers/Assistant.order-proposal";
import {
  proposalFixture,
  PROPOSAL_CATALOG_VERSION,
  PROPOSAL_INTRO,
} from "../Helpers/Assistant.proposal-fixture";

@Injectable()
export class OrderProposalService {
  constructor(private readonly ds: DataSource) {}
  /** Netlify CONTEXT is build-only. The explicit marker is set in Production context only.
   * Independent of the provider switch. Production and real accounts fail closed. Max 20 minute dev window. */
  enabled() {
    const e = process.env,
      now = Date.now(),
      since = Number(e["ASSISTANT_PROPOSAL_SINCE"]),
      until = Number(e["ASSISTANT_PROPOSAL_UNTIL"]);
    return (
      e["ASSISTANT_PROPOSAL_DEPLOY_CONTEXT"] === "production" &&
      e["SITE_NAME"] === "seasonal-manager-dev" &&
      e["ASSISTANT_PROPOSAL_ENABLED"] === "1" &&
      Number(e["ASSISTANT_PROPOSAL_USER_ID"]) === currentUserId() &&
      currentUserId() === 2 &&
      Number.isSafeInteger(since) &&
      Number.isSafeInteger(until) &&
      until > since &&
      until - since <= 1200000 &&
      now >= since &&
      now < until
    );
  }
  private gate() {
    if (!this.enabled())
      throw new ServiceUnavailableException({
        code: "proposal_disabled",
        message: "מסלול הצעת הדמה כבוי. אין אפשרות לשלוח.",
      });
  }
  status() {
    return { enabled: this.enabled() };
  }
  async create() {
    this.gate();
    const userId = currentUserId(),
      now = Date.now();
    return this.ds.transaction(async (m) => {
      const c = await m.save(
        AssistantConversationEntity,
        m.create(AssistantConversationEntity, {
          userId,
          kind: "order_proposal",
          title: "הצעת הזמנה מדומה",
          createdAt: now,
          updatedAt: now,
        }),
      );
      const state = newProposal({
        ownerId: userId,
        conversationId: c.id,
        draftId: randomUUID(),
      });
      await m.query(
        'INSERT INTO assistant_order_proposal ("conversationId","userId","draftId","catalogVersion",revision,state) VALUES ($1,$2,$3,$4,0,$5)',
        [
          c.id,
          userId,
          state.id,
          PROPOSAL_CATALOG_VERSION,
          JSON.stringify(state),
        ],
      );
      await m.save(
        AssistantMessageEntity,
        m.create(AssistantMessageEntity, {
          userId,
          conversationId: c.id,
          clientMessageId: randomUUID(),
          role: "assistant",
          content: PROPOSAL_INTRO,
          providerContent: "[proposal-only]",
          createdAt: now,
        }),
      );
      this.gate();
      return toConversation(c);
    });
  }
  private async owned(m: EntityManager, id: number, lock: boolean) {
    const rows = await m.query(
      `SELECT p.* FROM assistant_order_proposal p JOIN assistant_conversation c ON c.id=p."conversationId" AND c."userId"=p."userId" WHERE p."conversationId"=$1 AND p."userId"=$2 AND c.kind='order_proposal'${lock ? " FOR UPDATE OF p,c" : ""}`,
      [id, currentUserId()],
    );
    if (rows.length !== 1) throw new NotFoundException("ההצעה לא נמצאה");
    const p = rows[0];
    const state = p.state as ChatOrderProposal;
    const ctx: ProposalContext = {
      ownerId: currentUserId(),
      conversationId: id,
      draftId: p.draftId,
    };
    if (
      p.catalogVersion !== PROPOSAL_CATALOG_VERSION ||
      !state ||
      state.revision !== p.revision
    )
      throw new ConflictException("גרסת ההצעה אינה נתמכת");
    try {
      proposalPreview(state, ctx, proposalFixture(ctx.ownerId));
    } catch {
      throw new ConflictException("מצב ההצעה אינו תקין");
    }
    return { state, ctx };
  }
  private async snapshot(
    m: EntityManager,
    id: number,
    state: ChatOrderProposal,
    ctx: ProposalContext,
  ): Promise<ProposalSnapshot> {
    const messages = await m.find(AssistantMessageEntity, {
      where: { conversationId: id, userId: ctx.ownerId },
      order: { id: "ASC" },
      take: 201,
    });
    return {
      preview: proposalPreview(state, ctx, proposalFixture(ctx.ownerId)),
      messages: messages.map(toMessage),
    };
  }
  async read(id: number) {
    return this.ds.transaction(async (m) => {
      const { state, ctx } = await this.owned(m, id, true);
      return this.snapshot(m, id, state, ctx);
    });
  }
  async send(id: number, input: SendProposalInput) {
    this.gate();
    const userId = currentUserId();
    return this.ds.transaction(async (m) => {
      const { state, ctx } = await this.owned(m, id, true);
      const replay = await m.query(
        'SELECT content FROM assistant_proposal_turn WHERE "conversationId"=$1 AND "clientMessageId"=$2 AND "userId"=$3',
        [id, input.clientMessageId, userId],
      );
      if (replay.length) {
        if (replay[0].content !== input.content)
          throw new ConflictException("מזהה הודעה כבר בשימוש");
        this.gate();
        // Do not replay an old snapshot over newer edits. A retry never reapplies the turn.
        return this.snapshot(m, id, state, ctx);
      }
      if (input.expectedRevision !== state.revision)
        throw new ConflictException({
          code: "proposal_stale",
          message: "ההצעה השתנתה. יש לרענן לפני תיקון נוסף.",
        });
      if (state.revision >= 80)
        throw new ConflictException(
          "ההצעה הגיעה למגבלת ההודעות. פתח הצעה חדשה.",
        );
      const result = applyProposalMessage(
        state,
        input.content,
        input.expectedRevision,
        ctx,
        proposalFixture(userId),
      );
      const now = Date.now();
      for (const [role, content] of [
        ["user", input.content],
        ["assistant", result.reply],
      ] as const)
        await m.save(
          AssistantMessageEntity,
          m.create(AssistantMessageEntity, {
            userId,
            conversationId: id,
            clientMessageId: input.clientMessageId,
            role,
            content,
            providerContent: "[proposal-only]",
            createdAt: now + (role === "assistant" ? 1 : 0),
          }),
        );
      await m.query(
        'UPDATE assistant_order_proposal SET state=$1,revision=$2 WHERE "conversationId"=$3 AND "userId"=$4',
        [JSON.stringify(result.state), result.state.revision, id, userId],
      );
      await m.update(
        AssistantConversationEntity,
        { id, userId },
        { updatedAt: now },
      );
      const response = await this.snapshot(m, id, result.state, ctx);
      await m.query(
        'INSERT INTO assistant_proposal_turn ("conversationId","clientMessageId","userId",content) VALUES ($1,$2,$3,$4)',
        [id, input.clientMessageId, userId, input.content],
      );
      this.gate();
      return response;
    });
  }
}
