import { ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { OrderStatus, SaleMode, CustomerProposal } from '@seasonal-manager/shared-types';
import { createHash } from 'crypto';
import { currentUserId } from '../../Shared/Tenant/Tenant.helpers';
import { CustomerProposalFixture } from '../Service/CustomerProposal.fixture';
import { CustomerSaveScope } from '../Service/CustomerSave.scope';
import { ProposalFixtureRegistry } from '../Service/Proposal.fixture';
import { ProposalPreflight } from '../Service/Proposal.preflight';
import { proposalScopeLock } from '../Service/Proposal.lock';
import { customerDraftActions, orderManifestActions } from './AssistantAction.bridge';
import { AssistantActionCore } from './AssistantAction.core';
import type { AssistantAction } from './AssistantAction.contract';

export interface DraftHandoffRequest { revision: number; requestId: string; status?: 'draft' | 'active' }
export interface DraftHandoffSource { conversation: number; revision: number; status?: 'draft' | 'active' }
const stable = (x: unknown): string => JSON.stringify(x, (_k,v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a],[b]) => a.localeCompare(b))) : v);
const hash = (x: unknown) => createHash('sha256').update(stable(x)).digest('hex');

/** Server-loaded source bridge. Must be wired with assertReviewAllowed as core's
 * per-review/per-commit guard before exposing this controller. No direct saves. */
@Injectable()
export class AssistantActionHandoffService {
  constructor(private readonly ds: DataSource, private readonly core: AssistantActionCore) {}
  async prepare(conversation: number, request: DraftHandoffRequest) {
    if (!this.core.status().enabled) throw new ServiceUnavailableException('action_handoff_disabled');
    const source = { conversation, revision: request.revision, ...(request.status ? { status: request.status } : {}) };
    const { actions, identity } = await this.ds.transaction(async m => ({ actions: await this.load(m, source), identity: await this.identity(m, conversation) }));
    const binding = { version: 1, ...source, ...identity, actionsHash: hash(actions) };
    return this.core.review(conversation, request.requestId, actions, binding);
  }
  /** No core dependency in this static guard, so the core can register it
   * without a DI cycle. Uses its SAME manager before preview/confirmed writes. */
  static async sourceGuard(m: EntityManager, raw: unknown, owner: number, conversation: number, phase: 'review' | 'commit'): Promise<void> {
    void phase;
    if (owner !== currentUserId() || !raw || typeof raw !== 'object' || Array.isArray(raw)) throw new ServiceUnavailableException('invalid_source_binding');
    const binding = raw as Record<string, unknown>;
    if (Object.keys(binding).some(k => !['version','conversation','revision','status','actionsHash','kind','draftId'].includes(k)) || binding.version !== 1 || binding.conversation !== conversation || !Number.isSafeInteger(binding.revision) || Number(binding.revision) < 0 || Number(binding.revision) > 80 || typeof binding.actionsHash !== 'string' || !/^[a-f0-9]{64}$/.test(binding.actionsHash) || (binding.status !== undefined && !['draft','active'].includes(String(binding.status))))
      throw new ServiceUnavailableException('invalid_source_binding');
    const service = new AssistantActionHandoffService(m.connection, undefined as never);
    const identity = await service.identity(m, conversation);
    if (identity.kind !== binding.kind || identity.draftId !== binding.draftId) throw new ConflictException('source_proposal_identity_changed');
    const actions = await service.load(m, { conversation, revision: Number(binding.revision), ...(binding.status ? { status: binding.status as 'draft' | 'active' } : {}) });
    if (hash(actions) !== binding.actionsHash) throw new ConflictException('source_proposal_changed');
  }
  private async identity(m: EntityManager, conversation: number) {
    const owner = currentUserId();
    const [row] = await m.query(`SELECT c.kind, COALESCE(cp.draft, op."draftId") AS "draftId"
      FROM assistant_conversation c
      LEFT JOIN assistant_customer_proposal cp ON cp."conversationId"=c.id AND cp."userId"=c."userId"
      LEFT JOIN assistant_order_proposal op ON op."conversationId"=c.id AND op."userId"=c."userId"
      WHERE c.id=$1 AND c."userId"=$2`, [conversation, owner]);
    if (!row || !['customer_proposal','order_proposal'].includes(row.kind) || !row.draftId) throw new ConflictException('invalid_source_identity');
    return { kind: row.kind as string, draftId: row.draftId as string };
  }
  async load(m: EntityManager, source: DraftHandoffSource): Promise<AssistantAction[]> {
    const owner = currentUserId();
    await proposalScopeLock(m, owner, source.conversation);
    const [conversation] = await m.query('SELECT kind FROM assistant_conversation WHERE id=$1 AND "userId"=$2', [source.conversation, owner]);
    if (!conversation) throw new NotFoundException('source_conversation_not_found');
    if ((await m.query('SELECT 1 FROM assistant_action_review WHERE owner=$1 AND conversation=$2 AND receipt IS NOT NULL', [owner, source.conversation])).length) throw new ConflictException('source_already_saved');
    if (conversation.kind === 'customer_proposal') {
      const [row] = await m.query('SELECT * FROM assistant_customer_proposal WHERE "conversationId"=$1 AND "userId"=$2 FOR UPDATE', [source.conversation, owner]);
      if (!row || row.version !== 1 || row.revision !== source.revision || row.state?.revision !== row.revision) throw new ConflictException('source_proposal_stale');
      const fixtures = new CustomerProposalFixture(this.ds), fixture = await fixtures.find(m, row.fixture);
      if (!fixtures.active(fixture)) throw new ServiceUnavailableException('customer_proposal_disabled');
      await new CustomerSaveScope().required(m, row.fixture);
      if ((await m.query('SELECT 1 FROM assistant_customer_receipt WHERE owner=$1 AND conversation=$2', [owner, source.conversation])).length) throw new ConflictException('source_already_saved');
      return customerDraftActions(row.state as CustomerProposal, { ownerId: owner, conversationId: source.conversation, draftId: row.draft }, source.revision, fixture.catalog);
    }
    if (conversation.kind === 'order_proposal') {
      if (!source.status) throw new ConflictException('explicit_order_status_required');
      const fixtures = new ProposalFixtureRegistry(this.ds), fixture = await fixtures.required(m);
      if ((await m.query('SELECT 1 FROM assistant_receipt WHERE owner=$1 AND conversation=$2', [owner, source.conversation])).length) throw new ConflictException('source_already_saved');
      const manifest = await new ProposalPreflight(this.ds, fixture.binding.packs, 3).inspectInTransaction(m, source.conversation, source.revision, { mode: SaleMode.PreOrder, status: source.status as OrderStatus.Draft | OrderStatus.Active });
      return orderManifestActions(manifest, { ownerId: owner, conversationId: source.conversation, draftId: manifest.draftId }, source.revision);
    }
    // Existing supplier lane has no standalone save grant. Purchase lane's old
    // direct-save route has no managed synthetic save scope. Do not launder
    // either into a generic save permission via this handoff.
    throw new ServiceUnavailableException('source_lane_save_scope_not_available');
  }
}
