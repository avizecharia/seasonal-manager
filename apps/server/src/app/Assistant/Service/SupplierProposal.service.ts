import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from "@nestjs/common";
import { randomUUID } from "crypto";
import { DataSource, EntityManager } from "typeorm";
import {
  SupplierProposal,
  SupplierProposalCatalogRow,
  SupplierProposalSnapshot,
  SendProposalInput,
} from "@seasonal-manager/shared-types";
import { currentUserId } from "../../Shared/Tenant/Tenant.helpers";
import { proposalScopeLock } from "./Proposal.lock";
import {
  AssistantConversationEntity,
  AssistantMessageEntity,
} from "../Assistant.entities";
import {
  applySupplierProposalInterpretation,
  newSupplierProposal,
  supplierProposalPreview,
} from "../Helpers/Assistant.supplier-proposal";
import { fakeSupplierInterpretation } from "../Helpers/Assistant.supplier-fake";
import {
  SUPPLIER_INTERPRETER,
  LaneInterpreter,
  LANE_SERVICE_TIMEOUT_MS,
} from "../Helpers/Assistant.lane-interpreter";
import { toConversation, toMessage } from "../Helpers/Assistant.helpers";
import { sendProposalSchema } from "../Control/OrderProposal.controller";

/**
 * Supplier lane request path: chat-staged supplier proposals, review-only.
 * Nothing here creates a supplier row; creation happens only through the
 * purchase lane's explicit confirmation (inline new supplier). Storage is the
 * lane's own tables; owner isolation, per-turn idempotency keys and revision
 * checks mirror the customer lane.
 */
@Injectable()
export class SupplierProposalService {
  constructor(
    private readonly ds: DataSource,
    // Optional and unregistered in the app module: absent means the deterministic fallback.
    @Optional()
    @Inject(SUPPLIER_INTERPRETER)
    private readonly interpreter?: LaneInterpreter<SupplierProposal>,
  ) {}

  /** Fail closed: any interpreter error, timeout or late disable yields null,
   * which the reducer rejects without changing state. */
  private async candidate(
    input: SendProposalInput,
    state: SupplierProposal,
    ctx: { ownerId: number; conversationId: number; draftId: string },
  ): Promise<unknown> {
    if (!this.interpreter?.enabled(ctx)) return fakeSupplierInterpretation(input.content);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const raw = await Promise.race([
        this.interpreter.interpret({
          text: input.content,
          context: { ...ctx },
          state: structuredClone(state),
          // Synthetic-only scope evidence for the managed gate.
          syntheticEvidence: [state.fields.name, state.fields.phone, state.fields.email].filter(
            (s): s is string => typeof s === "string" && s.length > 0,
          ),
        }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error("supplier_service_timeout")),
            LANE_SERVICE_TIMEOUT_MS,
          );
        }),
      ]);
      return this.interpreter.enabled(ctx) ? raw : null;
    } catch {
      return null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private async catalog(m: EntityManager): Promise<SupplierProposalCatalogRow[]> {
    const rows = await m.query(
      `SELECT "userId" AS "ownerId", name, ("archivedAt" IS NOT NULL) AS archived FROM supplier`,
    );
    return rows as SupplierProposalCatalogRow[];
  }

  async create() {
    const owner = currentUserId();
    return this.ds.transaction(async (m) => {
      const now = Date.now();
      const conversation = await m.save(
        AssistantConversationEntity,
        m.create(AssistantConversationEntity, {
          userId: owner,
          kind: "supplier_proposal",
          title: "הצעת ספק בשיחה",
          createdAt: now,
          updatedAt: now,
        }),
      );
      const state = newSupplierProposal({
        ownerId: owner,
        conversationId: conversation.id,
        draftId: randomUUID(),
      });
      await m.query(
        `INSERT INTO assistant_supplier_proposal("conversationId","userId",draft,version,revision,state) VALUES($1,$2,$3,1,0,$4)`,
        [conversation.id, owner, state.id, JSON.stringify(state)],
      );
      await m.save(
        AssistantMessageEntity,
        m.create(AssistantMessageEntity, {
          userId: owner,
          conversationId: conversation.id,
          clientMessageId: randomUUID(),
          role: "assistant",
          content:
            "מה שם הספק החדש? אפשר לכתוב במשפט רגיל, עם טלפון או מייל אם צריך. שום דבר לא נשמר מהצ׳אט.",
          providerContent: "[supplier-proposal-only]",
          createdAt: now,
        }),
      );
      return toConversation(conversation);
    });
  }

  private async owned(m: EntityManager, id: number) {
    const owner = currentUserId();
    await proposalScopeLock(m, owner, id);
    const [row] = await m.query(
      `SELECT p.* FROM assistant_supplier_proposal p JOIN assistant_conversation c ON c.id=p."conversationId" AND c."userId"=p."userId" WHERE p."conversationId"=$1 AND p."userId"=$2 AND c.kind='supplier_proposal' FOR UPDATE OF p,c`,
      [id, owner],
    );
    if (!row) throw new NotFoundException("ההצעה לא נמצאה");
    const state = row.state as SupplierProposal;
    const ctx = { ownerId: owner, conversationId: id, draftId: row.draft };
    if (row.version !== 1 || !state || row.revision !== state.revision)
      throw new ConflictException("invalid_supplier_proposal");
    return { state, ctx };
  }

  private async snapshot(
    m: EntityManager,
    state: SupplierProposal,
    ctx: { ownerId: number; conversationId: number; draftId: string },
  ): Promise<SupplierProposalSnapshot> {
    const messages = await m.find(AssistantMessageEntity, {
      where: { userId: ctx.ownerId, conversationId: ctx.conversationId },
      order: { id: "ASC" },
      take: 161,
    });
    return {
      preview: supplierProposalPreview(state, ctx, await this.catalog(m)),
      messages: messages.map(toMessage),
    };
  }

  async read(id: number) {
    return this.ds.transaction(async (m) => {
      const { state, ctx } = await this.owned(m, id);
      return this.snapshot(m, state, ctx);
    });
  }

  async send(id: number, input: SendProposalInput) {
    if (sendProposalSchema.validate(input, { convert: false }).error)
      throw new BadRequestException("invalid_supplier_turn");
    return this.ds.transaction(async (m) => {
      const { state, ctx } = await this.owned(m, id);
      const [turn] = await m.query(
        `SELECT content FROM assistant_supplier_proposal_turn WHERE owner=$1 AND conversation=$2 AND key=$3`,
        [ctx.ownerId, id, input.clientMessageId],
      );
      if (turn) {
        if (turn.content !== input.content)
          throw new ConflictException("supplier_turn_key_conflict");
        return this.snapshot(m, state, ctx);
      }
      if (input.expectedRevision !== state.revision)
        throw new ConflictException({
          code: "supplier_proposal_stale",
          message: "ההצעה השתנתה. רענן לפני תיקון נוסף.",
        });
      const [{ count }] = await m.query(
        `SELECT count(*)::integer AS count FROM assistant_supplier_proposal_turn WHERE owner=$1 AND conversation=$2`,
        [ctx.ownerId, id],
      );
      if (count >= 80 || state.revision >= 80)
        throw new ConflictException("supplier_turn_limit");
      const catalog = await this.catalog(m);
      const result = applySupplierProposalInterpretation(
        state,
        await this.candidate(input, state, ctx),
        input.content,
        input.expectedRevision,
        ctx,
        catalog,
      );
      await m.query(
        `INSERT INTO assistant_supplier_proposal_turn(owner,conversation,key,content) VALUES($1,$2,$3,$4)`,
        [ctx.ownerId, id, input.clientMessageId, input.content],
      );
      for (const [role, content] of [
        ["user", input.content],
        ["assistant", result.reply],
      ] as const)
        await m.save(
          AssistantMessageEntity,
          m.create(AssistantMessageEntity, {
            userId: ctx.ownerId,
            conversationId: id,
            clientMessageId: input.clientMessageId,
            role,
            content,
            providerContent: "[supplier-proposal-only]",
            createdAt: Date.now(),
          }),
        );
      await m.query(
        `UPDATE assistant_supplier_proposal SET state=$1,revision=$2 WHERE "userId"=$3 AND "conversationId"=$4`,
        [JSON.stringify(result.state), result.state.revision, ctx.ownerId, id],
      );
      await m.update(
        AssistantConversationEntity,
        { id, userId: ctx.ownerId },
        { updatedAt: Date.now() },
      );
      return this.snapshot(m, result.state, ctx);
    });
  }
}
