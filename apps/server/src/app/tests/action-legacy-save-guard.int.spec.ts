import { CustomerConfirmationService } from '../Assistant/Service/CustomerConfirmation.service';
import { CustomerProposalFixture } from '../Assistant/Service/CustomerProposal.fixture';
import { ProposalConfirmationService } from '../Assistant/Service/ProposalConfirmation.service';
import { ProposalFixtureRegistry } from '../Assistant/Service/Proposal.fixture';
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
(url ? describe : describe.skip)('legacy and canonical saves share receipt boundary, real DB', () => {
  const schema = `cross_save_${Date.now()}`, env = { ...process.env };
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

  async function reset() {
    await ds.query('TRUNCATE assistant_fixture_set,assistant_action_review,assistant_action_context,assistant_conversation,customer,season,supplier,product,box,product_category CASCADE');
    process.env['ASSISTANT_SAVE_ENABLED']='0';
  }
  async function orderDraft() {
    const fixtureId=randomUUID(); process.env['ASSISTANT_SAVE_FIXTURE']=fixtureId;
    const installed=await installManagedProposalFixture(ds,{ownerId:11,expectedEmail:'handoff-owner@example.invalid',fixtureId});
    await ds.query('UPDATE assistant_fixture_set SET enabled=true WHERE id=$1',[fixtureId]);
    Object.assign(process.env,{ASSISTANT_SAVE_ENABLED:'1',ASSISTANT_SAVE_SINCE:String(Date.now()-1000),ASSISTANT_SAVE_UNTIL:String(Date.now()+1100000)});
    const conversation=await ds.manager.save(AssistantConversationEntity,{userId:11,kind:'order_proposal',title:'Synthetic',createdAt:Date.now(),updatedAt:Date.now()});
    const state=newProposal({ownerId:11,conversationId:conversation.id,draftId:randomUUID()});
    state.seasonId=installed.binding.catalog.seasons[0].id;state.customerId=installed.binding.catalog.customers[0].id;
    state.lines=[{packId:installed.binding.catalog.packs[0].id,cartons:2}];state.revision=1;state.provenance={season:'message',customer:'message',lines:'message'};
    await ds.query('INSERT INTO assistant_order_proposal("conversationId","userId","draftId","catalogVersion",revision,state) VALUES($1,11,$2,3,1,$3)',[conversation.id,state.id,JSON.stringify(state)]);
    return conversation.id;
  }
  async function setup(lane:'customer'|'order') {
    await reset();
    const id=lane==='customer'?await customerDraft('לקוח דמה תחרות'):await orderDraft();
    const service=lane==='customer'?new CustomerConfirmationService(ds,new CustomerProposalFixture(ds)):new ProposalConfirmationService(ds,new ProposalFixtureRegistry(ds));
    const old=lane==='customer'?await (service as CustomerConfirmationService).review(id,1):await (service as ProposalConfirmationService).review(id,1,'draft');
    const modern=await handoff.prepare(id,{requestId:randomUUID(),revision:1,...(lane==='order'?{status:'draft' as const}:{})});
    const legacyCommit=()=>service.commit(id,old.confirmationId,old.fingerprint);
    const modernCommit=()=>core.commit(modern.confirmationId,modern.fingerprint);
    const oldReview=()=>lane==='customer'?(service as CustomerConfirmationService).review(id,1):(service as ProposalConfirmationService).review(id,1,'draft');
    return {id,service,old,modern,legacyCommit,modernCommit,oldReview};
  }
  async function businessCount(lane:'customer'|'order') {
    return lane==='customer'?ds.manager.countBy(CustomerEntity,{userId:11,name:'לקוח דמה תחרות'}):ds.manager.count(SaleEntity);
  }
  for(const lane of ['customer','order'] as const) {
    it(`${lane}: canonical receipt blocks old review and pre-existing confirmation, canonical replay stable`,async()=>owner(async()=>{
      const s=await setup(lane),saved=await s.modernCommit();
      await expect(s.oldReview()).rejects.toThrow('source_already_saved');
      await expect(s.legacyCommit()).rejects.toThrow('source_already_saved');
      expect(await s.modernCommit()).toEqual(saved);
      expect(await businessCount(lane)).toBe(lane==='customer'?1:2);
      expect(await ds.query('SELECT 1 FROM '+(lane==='customer'?'assistant_customer_receipt':'assistant_receipt')+' WHERE owner=11 AND conversation=$1',[s.id])).toHaveLength(0);
    }));
    it(`${lane}: old receipt blocks canonical confirmation and retains legacy replay/recovery`,async()=>owner(async()=>{
      const s=await setup(lane),saved=await s.legacyCommit();
      await expect(s.modernCommit()).rejects.toThrow();
      expect(await s.legacyCommit()).toEqual(saved);
      expect((await s.service.recover(s.id)).receipt).toEqual(saved);
      expect(await businessCount(lane)).toBe(lane==='customer'?1:2);
    }));
    for(const first of ['canonical','legacy'] as const) {
      it(`${lane}: concurrent ${first}-first save commits once, other rolls back`,async()=>owner(async()=>{
        const s=await setup(lane);
        // Hold the exact common lock. Queue each contender deterministically,
        // observe that it is waiting in PostgreSQL, then release both.
        const blocker=ds.createQueryRunner();await blocker.connect();await blocker.startTransaction();
        await blocker.query('SELECT pg_advisory_xact_lock(7311002,11)');
        const firstWork=first==='canonical'?s.modernCommit:s.legacyCommit;
        const secondWork=first==='canonical'?s.legacyCommit:s.modernCommit;
        const waiters=async(n:number)=>{
          for(let i=0;i<200;i++){
            const [r]=await ds.query("SELECT count(*)::int AS n FROM pg_locks WHERE locktype='advisory' AND classid=7311002 AND objid=11 AND NOT granted");
            if(r.n>=n)return;
            await new Promise(r=>setTimeout(r,5));
          }
          throw new Error('expected real PostgreSQL lock wait');
        };
        const a=firstWork();const observedA=a.then(value=>({status:'fulfilled' as const,value}),reason=>({status:'rejected' as const,reason}));
        let observedB:typeof observedA;
        try {await waiters(1);const b=secondWork();observedB=b.then(value=>({status:'fulfilled' as const,value}),reason=>({status:'rejected' as const,reason}));await waiters(2);}
        finally {await blocker.commitTransaction();await blocker.release();}
        const results=await Promise.all([observedA,observedB!]);
        expect(results.map(x=>x.status)).toEqual(['fulfilled','rejected']);
        expect(await businessCount(lane)).toBe(lane==='customer'?1:2);
        const [count]=await ds.query('SELECT (SELECT count(*) FROM assistant_action_review WHERE owner=11 AND conversation=$1 AND receipt IS NOT NULL)+(SELECT count(*) FROM '+(lane==='customer'?'assistant_customer_receipt':'assistant_receipt')+' WHERE owner=11 AND conversation=$1) AS n',[s.id]);
        expect(Number(count.n)).toBe(1);
        const replay=first==='canonical'?s.modernCommit:s.legacyCommit;
        expect(await replay()).toEqual((results[0] as {value:unknown}).value);
      }));
    }
  }
});
