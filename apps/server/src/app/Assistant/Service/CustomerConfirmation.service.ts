import { CustomerSaveScope } from './CustomerSave.scope';
import { ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { createHash, randomUUID } from 'crypto';
import { DataSource, EntityManager } from 'typeorm';
import { CustomerProposal, CustomerSaveReview, CustomerSaveReceipt, createCustomerSchema } from '@seasonal-manager/shared-types';
import { currentUserId } from '../../Shared/Tenant/Tenant.helpers';
import { CustomerProposalFixture } from './CustomerProposal.fixture';
import { proposalSaveLock, proposalSaveFence, assertNoActionReceipt } from './ProposalSave.guard';
import { customerProposalPreview } from '../Helpers/Assistant.customer-proposal';
import { CustomerDal } from '../../Partners/Customer/Dal/Customer.dal';

/** Local acceptance only. Never registered as an interpreter tool. External-model
 * test flags and fixture exclusivity are not relaxed by this write path. */
@Injectable()
export class CustomerConfirmationService {
  constructor(private readonly ds: DataSource, private readonly fixtures: CustomerProposalFixture) {}
  private readonly saves = new CustomerSaveScope();
  private tx<T>(id: number, work: (m: EntityManager) => Promise<T>) {
    return this.ds.transaction(async m => { await proposalSaveLock(m, currentUserId(), id); await m.query('SELECT pg_advisory_xact_lock($1,-2147483647)',[currentUserId()]); return work(m); });
  }
  private async load(m: EntityManager, id: number) {
    const owner = currentUserId();
    const [p] = await m.query(`SELECT p.* FROM assistant_customer_proposal p JOIN assistant_conversation c ON c.id=p."conversationId" AND c."userId"=p."userId" WHERE p."conversationId"=$1 AND p."userId"=$2 AND c.kind='customer_proposal' FOR UPDATE OF p,c`, [id, owner]);
    if (!p) throw new NotFoundException('customer_proposal_not_found');
    const f = await this.fixtures.find(m, p.fixture);
    const state = p.state as CustomerProposal;
    if (p.version !== 1 || p.revision !== state?.revision) throw new ConflictException('invalid_customer_proposal');
    const preview = customerProposalPreview(state, { ownerId: owner, conversationId: id, draftId: p.draft }, f.catalog);
    return { p, f, state, preview };
  }
  private async receipt(m: EntityManager, id: number): Promise<CustomerSaveReceipt | undefined> {
    const [r] = await m.query('SELECT result FROM assistant_customer_receipt WHERE owner=$1 AND conversation=$2', [currentUserId(), id]);
    return r?.result;
  }
  private async fields(m: EntityManager, id: number, revision: number) {
    const { p, f, state, preview } = await this.load(m, id);
    if (!this.fixtures.active(f)) throw new ServiceUnavailableException('customer_proposal_disabled');
    if (state.revision !== revision || !preview.readyForReview) throw new ConflictException('customer_review_stale_or_incomplete');
    const checked = createCustomerSchema.validate(state.fields, { convert: false, allowUnknown: false });
    if (checked.error) throw new ConflictException('invalid_customer_fields');
    // Same owner lock is used by ordinary customer creation, serializing both paths.
    await m.query('SELECT pg_advisory_xact_lock($1,-2147483647)', [currentUserId()]);
    const rows: {name:string}[] = await m.query('SELECT name FROM customer WHERE "userId"=$1', [currentUserId()]);
    const canonical = (s:string) => s.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase();
    if (rows.some(r => canonical(r.name) === canonical(state.fields.name!))) throw new ConflictException('customer_duplicate_name');
    return { p, fields: { name: state.fields.name!, ...(state.fields.phone ? { phone: state.fields.phone } : {}), ...(state.fields.email ? { email: state.fields.email } : {}) } };
  }
  async recover(id: number) {
    return this.tx(id, async m => {
      const receipt=await this.receipt(m,id);
      if(receipt)return {available:false,mode:this.saves.mode(),receipt};
      const {p}=await this.load(m,id);return {...await this.saves.inspect(m,p.fixture),receipt};
    });
  }
  async review(id: number, revision: number): Promise<CustomerSaveReview> {
    return this.tx(id, async m => {
      if (await this.receipt(m, id)) throw new ConflictException('customer_already_saved');
      await assertNoActionReceipt(m, currentUserId(), id);
      const {p:bound}=await this.load(m,id);
      await this.saves.required(m,bound.fixture);
      const { p, fields } = await this.fields(m, id, revision);
      const [{ n }] = await m.query('SELECT count(*)::int AS n FROM assistant_customer_confirmation WHERE owner=$1 AND created_at>$2', [currentUserId(), Date.now()-60000]);
      if (n >= 20) throw new ConflictException('customer_review_limit');
      const confirmationId = randomUUID(), expiresAt = Date.now()+60000;
      const fingerprint = createHash('sha256').update(JSON.stringify([currentUserId(), id, p.draft, revision, fields])).digest('hex');
      await m.query('UPDATE assistant_customer_confirmation SET expires=0,fields=\'{}\'::jsonb WHERE owner=$1 AND conversation=$2', [currentUserId(), id]);
      await m.query('INSERT INTO assistant_customer_confirmation(id,owner,conversation,draft,revision,fingerprint,fields,expires,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)', [confirmationId,currentUserId(),id,p.draft,revision,fingerprint,JSON.stringify(fields),expiresAt,Date.now()]);
        await this.saves.required(m,p.fixture);
      return { confirmationId, fingerprint, revision, expiresAt, fields };
    });
  }
  async commit(id: number, confirmationId: string, fingerprint: string): Promise<CustomerSaveReceipt> {
    return this.tx(id, async m => {
      const [saved]=await m.query('SELECT * FROM assistant_customer_receipt WHERE owner=$1 AND conversation=$2',[currentUserId(),id]);
      if(saved){
        if(saved.confirmation===confirmationId&&saved.fingerprint===fingerprint)return saved.result as CustomerSaveReceipt;
        throw new ConflictException('invalid_customer_confirmation');
      }
      await assertNoActionReceipt(m, currentUserId(), id);
      await proposalSaveFence(m, currentUserId());
      const {p:bound}=await this.load(m,id);
      await this.saves.required(m,bound.fixture);
      const [c] = await m.query('SELECT * FROM assistant_customer_confirmation WHERE id=$1 AND owner=$2 AND conversation=$3 FOR UPDATE', [confirmationId,currentUserId(),id]);
      if (!c || c.fingerprint !== fingerprint) throw new ConflictException('invalid_customer_confirmation');
      if (Number(c.expires) <= Date.now()) throw new ConflictException('customer_confirmation_expired');
      const { p, fields } = await this.fields(m, id, c.revision);
      const actual = createHash('sha256').update(JSON.stringify([currentUserId(),id,p.draft,c.revision,fields])).digest('hex');
      if (p.draft !== c.draft || actual !== fingerprint || ['name','phone','email'].some(k => fields[k as keyof typeof fields] !== c.fields[k]))
        throw new ConflictException('customer_confirmation_stale');
      const customer = await CustomerDal.createInTransaction(m, fields);
      const result = { customerId: customer.id, name: customer.name };
        if (Number(c.expires) <= Date.now()) throw new ConflictException('customer_confirmation_expired');
      await m.query('INSERT INTO assistant_customer_receipt(owner,conversation,confirmation,customer,result,created_at,fingerprint,draft,fixture) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[currentUserId(),id,confirmationId,customer.id,JSON.stringify(result),Date.now(),fingerprint,p.draft,p.fixture]);
      await this.fixtures.find(m,p.fixture);
      await this.saves.required(m,p.fixture,true);
      await m.query('UPDATE assistant_customer_confirmation SET fields=\'{}\'::jsonb WHERE owner=$1 AND conversation=$2',[currentUserId(),id]);
      return result;
    });
  }
}
