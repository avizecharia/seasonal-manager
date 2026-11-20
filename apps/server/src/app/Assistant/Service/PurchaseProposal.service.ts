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
  ChatPurchaseProposal,
  PurchaseLaneReceipt,
  PurchaseProposalSnapshot,
  PurchaseStatus,
  SendProposalInput,
} from "@seasonal-manager/shared-types";
import { currentUserId } from "../../Shared/Tenant/Tenant.helpers";
import { proposalScopeLock } from "./Proposal.lock";
import {
  AssistantConversationEntity,
  AssistantMessageEntity,
} from "../Assistant.entities";
import {
  PurchaseProposalCatalog,
  applyPurchaseProposalInterpretation,
  newPurchaseProposal,
  purchaseProposalPreview,
} from "../Helpers/Assistant.purchase-proposal";
import { fakePurchaseInterpreter } from "../Helpers/Assistant.purchase-fake";
import { buildPurchaseManifest } from "../Helpers/Assistant.purchase-manifest";
import {
  commitPurchaseManifest,
  recoverPurchaseCommit,
} from "../Helpers/Assistant.purchase-commit";
import {
  PURCHASE_INTERPRETER,
  LaneInterpreter,
  LANE_SERVICE_TIMEOUT_MS,
} from "../Helpers/Assistant.lane-interpreter";
import { TypeOrmPurchaseCommitStore } from "./PurchaseCommit.adapter";
import { toConversation, toMessage } from "../Helpers/Assistant.helpers";
import { sendProposalSchema } from "../Control/OrderProposal.controller";

/**
 * Purchase lane request path: chat-staged purchase proposals, review-only
 * until the separate explicit confirmation. The confirmation builds the
 * canonical manifest and commits it atomically through the lane store;
 * confirmed purchases are created as Draft and activated on goods arrival,
 * matching the existing purchase flow. A typed "כן"/"שמור" in chat is never
 * a confirmation.
 */
@Injectable()
export class PurchaseProposalService {
  constructor(
    private readonly ds: DataSource,
    // Optional and unregistered in the app module: absent means the deterministic fallback.
    @Optional()
    @Inject(PURCHASE_INTERPRETER)
    private readonly interpreter?: LaneInterpreter<ChatPurchaseProposal>,
  ) {}

  private store() {
    return new TypeOrmPurchaseCommitStore(this.ds);
  }

  /** Fail closed: any interpreter error, timeout or late disable yields null,
   * which the reducer rejects without changing state. */
  private async candidate(
    input: SendProposalInput,
    state: ChatPurchaseProposal,
    ctx: { ownerId: number; conversationId: number; draftId: string },
    catalog: PurchaseProposalCatalog,
  ): Promise<unknown> {
    if (!this.interpreter?.enabled(ctx)) return fakePurchaseInterpreter(input.content);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      // Synthetic-only scope evidence: every resolved name the payload
      // carries, so the managed gate can refuse real catalog values.
      const names = [
        catalog.seasons.find((s) => s.id === state.seasonId)?.name,
        catalog.suppliers.find((s) => s.id === state.supplierId)?.name,
        state.newSupplier?.name,
        ...state.lines.map((l) => catalog.products.find((p) => p.id === l.productId)?.name),
      ];
      const raw = await Promise.race([
        this.interpreter.interpret({
          text: input.content,
          context: { ...ctx },
          state: structuredClone(state),
          syntheticEvidence: names.filter((s): s is string => typeof s === "string" && s.length > 0),
        }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error("purchase_service_timeout")),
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

  private async catalog(m: EntityManager): Promise<PurchaseProposalCatalog> {
    const owner = currentUserId();
    const [seasons, suppliers, products] = await Promise.all([
      m.query(
        `SELECT s.id, s."userId" AS "ownerId", s.name FROM season s WHERE s."userId"=$1`,
        [owner],
      ),
      m.query(
        `SELECT id, "userId" AS "ownerId", name, ("archivedAt" IS NOT NULL) AS archived FROM supplier WHERE "userId"=$1`,
        [owner],
      ),
      m.query(
        `SELECT id, "userId" AS "ownerId", name, ("archivedAt" IS NOT NULL) AS archived FROM product WHERE "userId"=$1`,
        [owner],
      ),
    ]);
    return { seasons, suppliers, products };
  }

  async create() {
    const owner = currentUserId();
    return this.ds.transaction(async (m) => {
      const now = Date.now();
      const conversation = await m.save(
        AssistantConversationEntity,
        m.create(AssistantConversationEntity, {
          userId: owner,
          kind: "purchase_proposal",
          title: "הצעת רכישה בשיחה",
          createdAt: now,
          updatedAt: now,
        }),
      );
      const state = newPurchaseProposal({
        ownerId: owner,
        conversationId: conversation.id,
        draftId: randomUUID(),
      });
      await m.query(
        `INSERT INTO assistant_purchase_proposal("conversationId","userId",draft,version,revision,state) VALUES($1,$2,$3,1,0,$4)`,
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
            "מה קונים? כתוב במשפט רגיל: עונה, ספק (קיים או חדש), סחורה וכמויות. שום דבר לא נשמר מהצ׳אט.",
          providerContent: "[purchase-proposal-only]",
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
      `SELECT p.* FROM assistant_purchase_proposal p JOIN assistant_conversation c ON c.id=p."conversationId" AND c."userId"=p."userId" WHERE p."conversationId"=$1 AND p."userId"=$2 AND c.kind='purchase_proposal' FOR UPDATE OF p,c`,
      [id, owner],
    );
    if (!row) throw new NotFoundException("ההצעה לא נמצאה");
    const state = row.state as ChatPurchaseProposal;
    const ctx = { ownerId: owner, conversationId: id, draftId: row.draft };
    if (row.version !== 1 || !state || row.revision !== state.revision)
      throw new ConflictException("invalid_purchase_proposal");
    return { state, ctx };
  }

  private async receipt(
    m: EntityManager,
    ctx: { ownerId: number; conversationId: number; draftId: string },
  ): Promise<PurchaseLaneReceipt | null> {
    const [row] = await m.query(
      `SELECT receipt FROM assistant_lane_receipt WHERE owner=$1 AND conversation=$2 AND draft=$3 AND lane='purchase'`,
      [ctx.ownerId, ctx.conversationId, ctx.draftId],
    );
    return (row?.receipt as PurchaseLaneReceipt) ?? null;
  }

  private async snapshot(
    m: EntityManager,
    state: ChatPurchaseProposal,
    ctx: { ownerId: number; conversationId: number; draftId: string },
  ): Promise<PurchaseProposalSnapshot> {
    const messages = await m.find(AssistantMessageEntity, {
      where: { userId: ctx.ownerId, conversationId: ctx.conversationId },
      order: { id: "ASC" },
      take: 161,
    });
    const receipt = await this.receipt(m, ctx);
    const preview = purchaseProposalPreview(state, ctx, await this.catalog(m));
    return {
      preview: receipt ? { ...preview, saved: true } : preview,
      messages: messages.map(toMessage),
      receipt,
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
      throw new BadRequestException("invalid_purchase_turn");
    return this.ds.transaction(async (m) => {
      const { state, ctx } = await this.owned(m, id);
      if (await this.receipt(m, ctx))
        throw new ConflictException("purchase_already_saved");
      const [turn] = await m.query(
        `SELECT content FROM assistant_purchase_proposal_turn WHERE owner=$1 AND conversation=$2 AND key=$3`,
        [ctx.ownerId, id, input.clientMessageId],
      );
      if (turn) {
        if (turn.content !== input.content)
          throw new ConflictException("purchase_turn_key_conflict");
        return this.snapshot(m, state, ctx);
      }
      if (input.expectedRevision !== state.revision)
        throw new ConflictException({
          code: "purchase_proposal_stale",
          message: "ההצעה השתנתה. רענן לפני תיקון נוסף.",
        });
      const [{ count }] = await m.query(
        `SELECT count(*)::integer AS count FROM assistant_purchase_proposal_turn WHERE owner=$1 AND conversation=$2`,
        [ctx.ownerId, id],
      );
      if (count >= 80 || state.revision >= 80)
        throw new ConflictException("purchase_turn_limit");
      const catalog = await this.catalog(m);
      const result = applyPurchaseProposalInterpretation(
        state,
        await this.candidate(input, state, ctx, catalog),
        input.content,
        input.expectedRevision,
        ctx,
        catalog,
      );
      await m.query(
        `INSERT INTO assistant_purchase_proposal_turn(owner,conversation,key,content) VALUES($1,$2,$3,$4)`,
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
            providerContent: "[purchase-proposal-only]",
            createdAt: Date.now(),
          }),
        );
      await m.query(
        `UPDATE assistant_purchase_proposal SET state=$1,revision=$2 WHERE "userId"=$3 AND "conversationId"=$4`,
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

  /**
   * The ONLY save path of the lane: explicit confirmation, separate from the
   * chat. Builds the canonical manifest from the reviewed state plus the
   * reviewer's explicit status choice and commits atomically. Retries are
   * safe: the same draft returns its original receipt. `draft`/`active`
   * mirrors the regular purchase form's טיוטה/פעילה choice.
   */
  async confirm(
    id: number,
    status: "draft" | "active",
  ): Promise<{ receipt: PurchaseLaneReceipt }> {
    const owner = currentUserId();
    const { state, ctx, catalog } = await this.ds.transaction(async (m) => {
      const found = await this.owned(m, id);
      const catalog = await this.catalog(m);
      return { ...found, catalog };
    });
    const existing = await recoverPurchaseCommit(
      this.store(),
      owner,
      ctx.conversationId,
      ctx.draftId,
    );
    if ("receipt" in existing)
      return { receipt: existing.receipt as PurchaseLaneReceipt };
    const preview = purchaseProposalPreview(state, ctx, catalog);
    if (state.cancelled || !preview.readyForReview)
      throw new ConflictException({
        code: "purchase_not_ready",
        message: "ההצעה עדיין לא מוכנה לאישור סופי. לא נשמרה רכישה.",
      });
    const season = catalog.seasons.find((s) => s.id === state.seasonId);
    if (!season) throw new ConflictException("invalid_purchase_proposal");
    const supplier = state.supplierId
      ? catalog.suppliers.find((s) => s.id === state.supplierId)
      : null;
    if (state.supplierId && !supplier)
      throw new ConflictException("invalid_purchase_proposal");
    const productName = (pid: number) => {
      const p = catalog.products.find((r) => r.id === pid);
      if (!p) throw new ConflictException("invalid_purchase_proposal");
      return p.name;
    };
    const manifest = buildPurchaseManifest({
      ownerId: ctx.ownerId,
      conversationId: ctx.conversationId,
      draftId: ctx.draftId,
      revision: state.revision,
      season: { id: season.id, name: season.name },
      supplier: supplier ? { id: supplier.id, name: supplier.name } : null,
      newSupplier: state.newSupplier,
      type: state.type!,
      consignmentPercent: state.consignmentPercent,
      // The reviewer's explicit choice, mirroring the regular purchase form:
      // פעילה activates on save (server stamps the activation time), טיוטה
      // stays a draft until activated on goods arrival.
      status: status === "active" ? PurchaseStatus.Active : PurchaseStatus.Draft,
      lines: state.lines.map((l) => ({
        productId: l.productId,
        product: productName(l.productId),
        boxCount: l.boxCount,
        itemsPerBox: l.itemsPerBox,
        unitCost: l.unitCost,
        boxPriceCents: l.boxPriceCents,
      })),
    });
    const receipt = await commitPurchaseManifest(manifest, this.store());
    return { receipt: receipt as PurchaseLaneReceipt };
  }

  /** Post-crash recovery: the receipt is the only record of what happened. */
  async recover(id: number) {
    const owner = currentUserId();
    const { ctx } = await this.ds.transaction(async (m) => this.owned(m, id));
    return recoverPurchaseCommit(this.store(), owner, ctx.conversationId, ctx.draftId);
  }
}
