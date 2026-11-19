import { CustomerSaveScope } from './CustomerSave.scope';
import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException, Optional, ServiceUnavailableException } from "@nestjs/common";
import { randomUUID } from "crypto";
import { DataSource, EntityManager } from "typeorm";
import { CustomerProposal, CustomerProposalSnapshot, CustomerProposalStatus, SendProposalInput } from "@seasonal-manager/shared-types";
import { currentUserId } from "../../Shared/Tenant/Tenant.helpers";
import { proposalScopeLock } from "./Proposal.lock";
import { AssistantConversationEntity, AssistantMessageEntity } from "../Assistant.entities";
import { applyCustomerProposalInterpretation, customerProposalPreview, newCustomerProposal } from "../Helpers/Assistant.customer-proposal";
import { fakeCustomerInterpretation } from "../Helpers/Assistant.customer-fake";
import { CUSTOMER_INTERPRETER, CustomerInterpreter, CUSTOMER_SERVICE_TIMEOUT_MS } from "../Helpers/Assistant.customer-interpreter";
import { toConversation, toMessage } from "../Helpers/Assistant.helpers";
import { CustomerProposalFixture } from "./CustomerProposal.fixture";
import { sendProposalSchema } from "../Control/OrderProposal.controller";
/** Fake-only durable proposal. Deliberately no customer DAL/service, save,
 * confirmation, ledger or provider dependency. No generic-assistant fallback. */
@Injectable()
export class CustomerProposalService {
  constructor(
    private readonly ds: DataSource,
    private readonly fixtures: CustomerProposalFixture,
    // Optional and unregistered in the app module: absent means the existing fixed-syntax fake path.
    @Optional() @Inject(CUSTOMER_INTERPRETER) private readonly interpreter?: CustomerInterpreter,
  ) {}
  /** True only while the managed interpreter is actually enabled for this owner; never claims a model otherwise. */
  private free(ownerId: number) {
    return !!this.interpreter?.enabled({ ownerId, conversationId: 1, draftId: "status" });
  }
  private transport(ownerId: number): "none" | "local_mock" | "external_live" {
    if (!this.free(ownerId)) return "none";
    return this.interpreter?.channel === "external_live" ? "external_live" : "local_mock";
  }
  /** Fail closed: any interpreter error, timeout or late disable yields null, which the reducer rejects without changing state. */
  private async candidate(input: SendProposalInput, state: CustomerProposal, ctx: { ownerId: number; conversationId: number; draftId: string }): Promise<unknown> {
    if (!this.interpreter?.enabled(ctx)) return fakeCustomerInterpretation(input.content);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const raw = await Promise.race([
        this.interpreter.interpret({ text: input.content, context: { ...ctx }, state: structuredClone(state) }),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('customer_service_timeout')), CUSTOMER_SERVICE_TIMEOUT_MS); }),
      ]);
      return this.interpreter.enabled(ctx) ? raw : null;
    } catch { return null; } finally { if (timer) clearTimeout(timer); }
  }
  async status(): Promise<CustomerProposalStatus> {
    try {
      const f = await this.fixtures.find();
      const enabled = this.fixtures.active(f);
      return { available: true, enabled, mode: enabled && this.free(f.owner) ? "free_language_dev_fake_no_save" : "fake_fixed_syntax_no_save", transport: enabled ? this.transport(f.owner) : "none" };
    } catch { return { available: false, enabled: false, mode: "fake_fixed_syntax_no_save", transport: "none" }; }
  }
  private async scope(m: EntityManager, mutable: boolean, expectedFixture?: string) {
    const f = await this.fixtures.find(m, expectedFixture);
    if (mutable && !this.fixtures.active(f)) throw new ServiceUnavailableException({ code: 'customer_proposal_disabled', message: 'מסלול הצעת הלקוח המדומה כבוי.' });
    return f;
  }
  async create() {
    const owner = currentUserId();
    return this.ds.transaction(async (m) => {
      const f = await this.scope(m, true), now = Date.now();
      const conversation = await m.save(AssistantConversationEntity, m.create(AssistantConversationEntity, {
        userId: owner, kind: 'customer_proposal', title: 'הצעת לקוח מדומה', createdAt: now, updatedAt: now,
      }));
      const state = newCustomerProposal({ ownerId: owner, conversationId: conversation.id, draftId: randomUUID() });
      await m.query('INSERT INTO assistant_customer_proposal("conversationId","userId",draft,version,revision,fixture,state) VALUES($1,$2,$3,1,0,$4,$5)', [conversation.id, owner, state.id, f.id, JSON.stringify(state)]);
      await m.save(AssistantMessageEntity, m.create(AssistantMessageEntity, { userId: owner, conversationId: conversation.id,
        clientMessageId: randomUUID(), role: 'assistant', content: this.free(owner)
          ? 'פענוח שפה חופשית, נתוני דמה בלבד וללא שמירת לקוח בעסק. מה שם לקוח הדמה החדש? אפשר לכתוב במשפט רגיל.'
          : 'דמו קבוע, ללא מודל וללא שמירת לקוח בעסק. מה שם לקוח הדמה החדש? השתמש בשורה שם: ולאחריה השם.',
        providerContent: '[customer-proposal-only]', createdAt: now }));
      await this.scope(m, true, f.id);
      return toConversation(conversation);
    });
  }
  private async owned(m: EntityManager, id: number) {
    const owner = currentUserId();
    await proposalScopeLock(m, owner, id);
    const [row] = await m.query(`SELECT p.* FROM assistant_customer_proposal p JOIN assistant_conversation c ON c.id=p."conversationId" AND c."userId"=p."userId" WHERE p."conversationId"=$1 AND p."userId"=$2 AND c.kind='customer_proposal' FOR UPDATE OF p,c`, [id, owner]);
    if (!row) throw new NotFoundException('ההצעה לא נמצאה');
    const state = row.state as CustomerProposal;
    const ctx = { ownerId: owner, conversationId: id, draftId: row.draft };
    if (row.version !== 1 || !state || row.revision !== state.revision) throw new ConflictException('invalid_customer_proposal');
    const f = await this.scope(m, false, row.fixture);
    try { customerProposalPreview(state, ctx, f.catalog); } catch { throw new ConflictException('invalid_customer_proposal'); }
    return { state, ctx, f };
  }
  private async snapshot(m: EntityManager, state: CustomerProposal, ctx: { ownerId: number; conversationId: number; draftId: string }, catalog: Parameters<typeof customerProposalPreview>[2]): Promise<CustomerProposalSnapshot> {
    const messages = await m.find(AssistantMessageEntity, { where: { userId: ctx.ownerId, conversationId: ctx.conversationId }, order: { id: 'ASC' }, take: 161 });
    const [receipt]=await m.query('SELECT result FROM assistant_customer_receipt WHERE owner=$1 AND conversation=$2',[ctx.ownerId,ctx.conversationId]);
    const [row]=await m.query('SELECT fixture FROM assistant_customer_proposal WHERE "userId"=$1 AND "conversationId"=$2',[ctx.ownerId,ctx.conversationId]);
    const scope=await new CustomerSaveScope().inspect(m,row.fixture);
    const save={...scope,receipt:receipt?.result};
    const preview=customerProposalPreview(state,ctx,catalog);
    return {preview:{...preview,saved:!!receipt,saveAvailable:!receipt&&scope.available,readyForReview:!receipt&&preview.readyForReview},save,messages:messages.map(toMessage)};
  }
  async read(id: number) {
    return this.ds.transaction(async (m) => {
      const { state, ctx, f } = await this.owned(m, id);
      return this.snapshot(m, state, ctx, f.catalog);
    });
  }
  async send(id: number, input: SendProposalInput) {
    if (sendProposalSchema.validate(input, { convert: false }).error) throw new BadRequestException('invalid_customer_turn');
    return this.ds.transaction(async (m) => {
      const { state, ctx, f } = await this.owned(m, id);
      await this.scope(m, true, f.id);
      if ((await m.query('SELECT 1 FROM assistant_customer_receipt WHERE owner=$1 AND conversation=$2', [ctx.ownerId, id])).length)
        throw new ConflictException('customer_already_saved');
      const [turn] = await m.query('SELECT content FROM assistant_customer_proposal_turn WHERE owner=$1 AND conversation=$2 AND key=$3', [ctx.ownerId, id, input.clientMessageId]);
      if (turn) {
        if (turn.content !== input.content) throw new ConflictException('customer_turn_key_conflict');
        return this.snapshot(m, state, ctx, f.catalog);
      }
      if (input.expectedRevision !== state.revision) throw new ConflictException({ code: 'customer_proposal_stale', message: 'ההצעה השתנתה. רענן לפני תיקון נוסף.' });
      const [{ count }] = await m.query('SELECT count(*)::integer AS count FROM assistant_customer_proposal_turn WHERE owner=$1 AND conversation=$2', [ctx.ownerId, id]);
      if (count >= 80 || state.revision >= 80) throw new ConflictException('customer_turn_limit');
      const result = applyCustomerProposalInterpretation(state, await this.candidate(input, state, ctx), input.content, input.expectedRevision, ctx, f.catalog);
      await m.query('INSERT INTO assistant_customer_proposal_turn(owner,conversation,key,content) VALUES($1,$2,$3,$4)', [ctx.ownerId, id, input.clientMessageId, input.content]);
      for (const [role, content] of [['user', input.content], ['assistant', result.reply]] as const)
        await m.save(AssistantMessageEntity, m.create(AssistantMessageEntity, { userId: ctx.ownerId, conversationId: id, clientMessageId: input.clientMessageId,
          role, content, providerContent: '[customer-proposal-only]', createdAt: Date.now() }));
      await m.query('UPDATE assistant_customer_proposal SET state=$1,revision=$2 WHERE "userId"=$3 AND "conversationId"=$4', [JSON.stringify(result.state), result.state.revision, ctx.ownerId, id]);
      await m.update(AssistantConversationEntity, { id, userId: ctx.ownerId }, { updatedAt: Date.now() });
      const fresh = await this.scope(m, true, f.id);
      return this.snapshot(m, result.state, ctx, fresh.catalog);
    });
  }
}
