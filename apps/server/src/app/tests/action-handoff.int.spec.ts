import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Client } from 'pg';
import { randomUUID } from 'crypto';
import { CreateCustomerInput, OrderStatus } from '@seasonal-manager/shared-types';
import { buildDataSourceOptions } from '../database/data-source';
import { AssistantActionCore } from '../Assistant/Actions/AssistantAction.core';
import { AssistantActionHandoffService } from '../Assistant/Actions/AssistantAction.handoff.service';
import { AssistantActionHandoffController } from '../Assistant/Actions/AssistantAction.handoff.controller';
import { BusinessActionAdapter } from '../Assistant/Actions/BusinessAction.adapter';
import { AssistantActionAdapter } from '../Assistant/Actions/AssistantAction.contract';
import { newCustomerProposal } from '../Assistant/Helpers/Assistant.customer-proposal';
import { newProposal } from '../Assistant/Helpers/Assistant.order-proposal';
import { installManagedProposalFixture } from '../Assistant/Service/Proposal.fixture-install';
import { AssistantConversationEntity } from '../Assistant/Assistant.entities';
import { CustomerEntity, SaleEntity } from '../entities/entities';
import { CustomerDal } from '../Partners/Customer/Dal/Customer.dal';
import { runAsUser } from '../Shared/Tenant/Tenant.helpers';
const url = process.env['DATABASE_URL'];
(url ? describe : describe.skip)('stored lane proposal to guarded generic action review, real DB + HTTP', () => {
  const schema = `handoff_${Date.now()}`, env = { ...process.env };
  let ds: DataSource, app: INestApplication, base: string, core: AssistantActionCore, handoff: AssistantActionHandoffService;
  const owner = <T>(work: () => Promise<T>) => runAsUser(11, work);
  let fixture: string;
  const customerAdapter: AssistantActionAdapter = {
    supports: kind => kind === 'customer.create',
    async apply(m, action) { const saved = await CustomerDal.createInTransaction(m, action.input as unknown as CreateCustomerInput); return { kind: action.kind, title: 'customer create', data: { name: saved.name }, createdId: saved.id, refresh: ['customers'] }; },
  };
  const request = async (conversation: number, body: unknown, header = '1') => {
    const response = await fetch(`${base}/assistant/actions/from-proposal/${conversation}/review`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-proposal-request': header }, body: JSON.stringify(body) });
    return { status: response.status, body: await response.json() };
  };
  beforeAll(async () => {
    const c = new Client({ connectionString: url }); await c.connect(); await c.query(`CREATE SCHEMA "${schema}"`); await c.end();
    ds = new DataSource(buildDataSourceOptions({ ...process.env, DB_SCHEMA: schema })); await ds.initialize();
    await ds.query(`INSERT INTO app_user(id,email,"passwordHash",role,"mustChangePassword") VALUES(11,'handoff-owner@example.invalid','synthetic','user',false),(12,'handoff-foreign@example.invalid','synthetic','user',false)`);
    Object.assign(process.env, { SITE_NAME: 'seasonal-manager-dev', ASSISTANT_CUSTOMER_ENV: 'seasonal-manager-dev', ASSISTANT_SAVE_ENV: 'seasonal-manager-dev', ASSISTANT_ENGINE_ENABLED: '0', ASSISTANT_PROPOSAL_ENABLED: '0', ASSISTANT_SAVE_ENABLED: '0', ASSISTANT_INTERPRET_ENABLED: '0', ASSISTANT_CUSTOMER_INTERPRET_ENABLED: '0', ASSISTANT_CUSTOMER_ENABLED: '1', ASSISTANT_CUSTOMER_SAVE_LOCAL: '1', ASSISTANT_CUSTOMER_SAVE_ENABLED: '0', ASSISTANT_CUSTOMER_SINCE: String(Date.now()-1000), ASSISTANT_CUSTOMER_UNTIL: String(Date.now()+1100000) });
    core = new AssistantActionCore(ds, [customerAdapter, new BusinessActionAdapter()], () => process.env['SITE_NAME'] === 'seasonal-manager-dev', AssistantActionHandoffService.sourceGuard);
    handoff = new AssistantActionHandoffService(ds, core);
    const module = await Test.createTestingModule({ controllers: [AssistantActionHandoffController], providers: [{ provide: AssistantActionHandoffService, useValue: handoff }] }).compile();
    app = module.createNestApplication();
    app.use((_req: unknown, _res: unknown, next: () => void) => runAsUser(11, next));
    await app.listen(0, '127.0.0.1'); base = await app.getUrl();
  }, 60000);
  afterAll(async () => {
    await app?.close(); await ds?.destroy();
    for (const key of Object.keys(process.env)) if (!(key in env)) delete process.env[key]; Object.assign(process.env, env);
    const c = new Client({ connectionString: url }); await c.connect(); await c.query(`DROP SCHEMA "${schema}" CASCADE`); await c.end();
  });
  async function customerDraft(name: string) {
    return owner(async () => {
      const existing = await ds.manager.save(CustomerEntity, { userId: 11, name: 'לקוח דמה קיים' });
      fixture = randomUUID(); process.env['ASSISTANT_CUSTOMER_FIXTURE'] = fixture;
      await ds.query(`INSERT INTO assistant_customer_fixture(id,owner,environment,version,enabled,expected_email,binding) VALUES($1,11,'seasonal-manager-dev',1,true,'handoff-owner@example.invalid',$2)`, [fixture, JSON.stringify([{ id: existing.id, name: existing.name, archived: false }])]);
      const conversation = await ds.manager.save(AssistantConversationEntity, { userId: 11, kind: 'customer_proposal', title: 'Synthetic', createdAt: Date.now(), updatedAt: Date.now() });
      const state = newCustomerProposal({ ownerId: 11, conversationId: conversation.id, draftId: randomUUID() }); state.fields.name = name; state.revision = 1;
      await ds.query('INSERT INTO assistant_customer_proposal("conversationId","userId",draft,version,revision,fixture,state) VALUES($1,11,$2,1,1,$3,$4)', [conversation.id, state.id, fixture, JSON.stringify(state)]);
      return conversation.id;
    });
  }
  it('loads only server draft, previews without creating customer, then requires explicit core confirmation', async () => owner(async () => {
    const id = await customerDraft('לקוח דמה למסירה'), requestId = randomUUID();
    const review = await request(id, { requestId, revision: 1 });
    expect(review.status).toBe(201);
    expect(await ds.manager.countBy(CustomerEntity, { name: 'לקוח דמה למסירה', userId: 11 })).toBe(0);
    const [stored] = await ds.query('SELECT source_permission FROM assistant_action_review WHERE id=$1', [review.body.confirmationId]);
    expect(stored.source_permission).toMatchObject({ conversation: id, revision: 1, version: 1 });
    expect((await request(id, { requestId, revision: 1 })).body.confirmationId).toBe(review.body.confirmationId);
    const saved = await core.commit(review.body.confirmationId, review.body.fingerprint);
    expect(await ds.manager.countBy(CustomerEntity, { name: 'לקוח דמה למסירה', userId: 11 })).toBe(1);
    expect(await core.commit(review.body.confirmationId, review.body.fingerprint)).toEqual(saved);
    await expect(handoff.prepare(id, { requestId: randomUUID(), revision: 1 })).rejects.toThrow();
  }));
  it('refuses stale revisions, foreign owner, disabled source gate, forged body state and wrong CSRF', async () => owner(async () => {
    const id = await customerDraft('לקוח דמה חסום');
    expect((await request(id, { requestId: randomUUID(), revision: 0 })).status).toBe(409);
    expect((await request(id, { requestId: randomUUID(), revision: 1, state: { fields: { name: 'forged' } } })).status).toBe(400);
    expect((await request(id, { requestId: randomUUID(), revision: 1 }, '0')).status).toBe(403);
    await runAsUser(12, async () => { await expect(handoff.prepare(id, { requestId: randomUUID(), revision: 1 })).rejects.toThrow(); });
    process.env['ASSISTANT_CUSTOMER_SAVE_LOCAL'] = '0';
    expect((await request(id, { requestId: randomUUID(), revision: 1 })).status).toBe(503);
    process.env['ASSISTANT_CUSTOMER_SAVE_LOCAL'] = '1';
  }));
  it('rechecks lane save permission, source revision and fixture validity at generic core commit', async () => owner(async () => {
    const id = await customerDraft('לקוח דמה פקיעה');
    const review = await handoff.prepare(id, { requestId: randomUUID(), revision: 1 });
    process.env['ASSISTANT_CUSTOMER_SAVE_LOCAL'] = '0';
    await expect(core.commit(review.confirmationId, review.fingerprint)).rejects.toThrow();
    process.env['ASSISTANT_CUSTOMER_SAVE_LOCAL'] = '1';
    await ds.query('UPDATE assistant_customer_proposal SET revision=2,state=jsonb_set(state,\'{revision}\',\'2\') WHERE "conversationId"=$1', [id]);
    await expect(core.commit(review.confirmationId, review.fingerprint)).rejects.toThrow();
    expect(await ds.manager.countBy(CustomerEntity, { name: 'לקוח דמה פקיעה', userId: 11 })).toBe(0);
  }));
  it('customer source binding cannot enable a core composed without its source guard', async () => owner(async () => {
    const id = await customerDraft('לקוח דמה ללא מגן');
    const unsafeCore = new AssistantActionCore(ds, [customerAdapter], () => true);
    await expect(new AssistantActionHandoffService(ds, unsafeCore).prepare(id, { requestId: randomUUID(), revision: 1 })).rejects.toThrow();
  }));
  it('keeps supplier/purchase source handoff off without inventing source save campaigns', async () => owner(async () => {
    for (const kind of ['supplier_proposal','purchase_proposal'] as const) {
      const conversation = await ds.manager.save(AssistantConversationEntity, { userId: 11, kind, title: 'Synthetic', createdAt: Date.now(), updatedAt: Date.now() });
      await expect(handoff.prepare(conversation.id, { requestId: randomUUID(), revision: 0, status: 'draft' })).rejects.toThrow('source_lane_save_scope_not_available');
    }
  }));
  it('bridges stored order preflight actual boxes with existing exclusive fixture and explicit status', async () => owner(async () => {
    // Dedicated fake owner has no previous catalog data. Reset only this schema.
    await ds.query('TRUNCATE assistant_action_review,assistant_action_context,assistant_conversation,customer,season,supplier,product,box,product_category CASCADE');
    process.env['ASSISTANT_SAVE_ENABLED'] = '0';
    const fixtureId = randomUUID(); process.env['ASSISTANT_SAVE_FIXTURE'] = fixtureId;
    const installed = await installManagedProposalFixture(ds, { ownerId: 11, expectedEmail: 'handoff-owner@example.invalid', fixtureId });
    await ds.query('UPDATE assistant_fixture_set SET enabled=true WHERE id=$1', [fixtureId]);
    process.env['ASSISTANT_SAVE_ENABLED'] = '1'; process.env['ASSISTANT_SAVE_SINCE'] = String(Date.now()-1000); process.env['ASSISTANT_SAVE_UNTIL'] = String(Date.now()+1100000);
    const conversation = await ds.manager.save(AssistantConversationEntity, { userId: 11, kind: 'order_proposal', title: 'Synthetic', createdAt: Date.now(), updatedAt: Date.now() });
    const state = newProposal({ ownerId: 11, conversationId: conversation.id, draftId: randomUUID() });
    state.seasonId = installed.binding.catalog.seasons[0].id; state.customerId = installed.binding.catalog.customers[0].id;
    state.lines = [{ packId: installed.binding.catalog.packs[0].id, cartons: 2 }]; state.revision = 1; state.provenance = { season: 'message', customer: 'message', lines: 'message' };
    await ds.query('INSERT INTO assistant_order_proposal("conversationId","userId","draftId","catalogVersion",revision,state) VALUES($1,11,$2,3,1,$3)', [conversation.id,state.id,JSON.stringify(state)]);
    await expect(handoff.prepare(conversation.id, { requestId: randomUUID(), revision: 1 })).rejects.toThrow('explicit_order_status_required');
    const review = await handoff.prepare(conversation.id, { requestId: randomUUID(), revision: 1, status: 'active' });
    expect(await ds.manager.count(SaleEntity)).toBe(0);
    process.env['ASSISTANT_SAVE_ENABLED'] = '0'; await expect(core.commit(review.confirmationId,review.fingerprint)).rejects.toThrow();
    process.env['ASSISTANT_SAVE_ENABLED'] = '1'; await core.commit(review.confirmationId,review.fingerprint);
    const rows = await ds.manager.find(SaleEntity); expect(rows).toHaveLength(2); expect(rows.every(r => r.status === OrderStatus.Active && installed.binding.packs[0].boxIds.includes(r.boxId))).toBe(true);
  }));
});
