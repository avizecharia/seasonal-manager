import {DataSource} from 'typeorm';
import {PostgresTokenLedger,TOKENS_PER_MINUTE_CAP} from './Assistant.ledger';
import {GENERAL_ACTION_QUALIFICATION_ID,GENERAL_ACTION_QUALIFICATION_CAP} from '../Actions/AssistantAction.interpreter';
const url=process.env.DATABASE_URL;
/** Disposable schema: a new campaign still counts every earlier row, in any campaign, against the minute and day caps; 3rd call refused. */
(url?describe:describe.skip)('v9 two-call campaign shares the global minute and day caps',()=>{
 let ds:DataSource,ledger:PostgresTokenLedger;const T=1_800_000_000_000,cap={sinceMs:0,maxCalls:GENERAL_ACTION_QUALIFICATION_CAP,campaignId:GENERAL_ACTION_QUALIFICATION_ID};
 beforeAll(async()=>{const schema='ledgercampaign_'+Date.now()+'_'+process.pid;const boot=new DataSource({type:'postgres',url});await boot.initialize();await boot.query(`CREATE SCHEMA "${schema}"`);await boot.destroy();
  ds=new DataSource({type:'postgres',url,schema,extra:{options:`-c search_path=${schema}`}});await ds.initialize();
  expect((await ds.query('SHOW search_path'))[0].search_path).toBe(schema);
  await ds.query(`CREATE TABLE assistant_token_ledger (id SERIAL PRIMARY KEY,"atMs" bigint NOT NULL,reserved int NOT NULL,actual int,state varchar(16) NOT NULL,"blockedUntilMs" bigint,campaign_id text,qa_allowance_id text,qa_payload_sha256 text)`);
  ledger=new PostgresTokenLedger(ds);});
 afterAll(async()=>{await ds.query(`DROP SCHEMA "${(ds.options as any).schema}" CASCADE`);await ds.destroy();});
 beforeEach(()=>ds.query('TRUNCATE assistant_token_ledger'));
 it('old exhausted campaign rows do not block the new campaign, but their minute tokens count',async()=>{
  for(let i=0;i<3;i++)await ds.query(`INSERT INTO assistant_token_ledger("atMs",reserved,actual,state,campaign_id) VALUES($1,4500,4500,'done','general_action_business_v5_20261121')`,[T-30_000]);
  const r=await ledger.reserve(4141,T,cap);
  expect(r).toMatchObject({ok:false,reason:'minute'});
  expect(await ledger.reserve(4141,T+60_000,cap)).toMatchObject({ok:true});
 });
 it('the cap is two calls under the v9 id',()=>{expect(GENERAL_ACTION_QUALIFICATION_CAP).toBe(2);expect(GENERAL_ACTION_QUALIFICATION_ID).toBe('general_action_synthetic_v9_20261129');});
 it('spent v6, v7 and v8 rounds (3, 3 and 1 rows) are excluded from the v9 call count, still count tokens, and stay untouched',async()=>{
  const V6='general_action_synthetic_v6_20261126',V7='general_action_synthetic_v7_20261127',V8='general_action_synthetic_v8_20261128';
  await ds.query(`INSERT INTO assistant_token_ledger("atMs",reserved,actual,state,campaign_id) VALUES($1,4141,976,'done',$4),($2,4143,1055,'done',$4),($3,4203,NULL,'failed',$4)`,[T-9_000_000,T-8_900_000,T-8_800_000,V6]);
  await ds.query(`INSERT INTO assistant_token_ledger("atMs",reserved,actual,state,campaign_id) VALUES($1,4156,NULL,'failed',$4),($2,4167,1106,'done',$4),($3,4167,1099,'done',$4)`,[T-150_000,T-75_000,T-30_000,V7]);
  await ds.query(`INSERT INTO assistant_token_ledger("atMs",reserved,actual,state,campaign_id) VALUES($1,4167,940,'done',$2)`,[T-9_500_000,V8]);
  expect(await ledger.reserve(4141,T,cap)).toMatchObject({ok:false,reason:'minute'});
  const first:any=await ledger.reserve(4141,T+70_000,cap);expect(first.ok).toBe(true);
  const second:any=await ledger.reserve(4141,T+200_000,cap);expect(second.ok).toBe(true);
  expect(await ledger.reserve(4141,T+400_000,cap)).toMatchObject({ok:false,reason:'calls'});
  for(const [id,n] of [[V6,3],[V7,3],[V8,1],[GENERAL_ACTION_QUALIFICATION_ID,2]] as const){const r=await ds.query(`SELECT count(*)::int n FROM assistant_token_ledger WHERE campaign_id=$1`,[id]);expect(r[0].n).toBe(n);}
 });
 it('day sum counts other campaigns and null-campaign rows',async()=>{
  await ds.query(`INSERT INTO assistant_token_ledger("atMs",reserved,actual,state,campaign_id) VALUES($1,99000,99000,'done',NULL)`,[T-3_600_000]);
  expect(await ledger.reserve(4141,T,cap)).toMatchObject({ok:false,reason:'day'});
 });
 it('first two v9 reserves are accepted; any third call is refused with calls whatever the first two ended as (done, failed, blocked, or still reserved)',async()=>{
  for(const end of ['done','failed','blocked','reserved'] as const){
   await ds.query('TRUNCATE assistant_token_ledger');
   const r:any=await ledger.reserve(4141,T,cap);expect(r.ok).toBe(true);
   if(end==='done')await ledger.settle(r.id,3000);if(end==='failed')await ledger.fail(r.id);if(end==='blocked')await ledger.block(r.id,0);
   const r2:any=await ledger.reserve(4141,T+120_000,cap);expect(r2.ok).toBe(true);
   if(end==='done')await ledger.settle(r2.id,3000);if(end==='failed')await ledger.fail(r2.id);if(end==='blocked')await ledger.block(r2.id,0);
   expect(await ledger.reserve(4141,T+240_000,cap)).toMatchObject({ok:false,reason:'calls'});
   expect(await ledger.reserve(4141,T+10*60_000,cap)).toMatchObject({ok:false,reason:'calls'});
   expect((await ds.query(`SELECT count(*)::int n FROM assistant_token_ledger`))[0].n).toBe(2);
  }
  expect(TOKENS_PER_MINUTE_CAP).toBe(6000);
 });
 it('a second call inside the minute window is refused on minute tokens and inserts no row',async()=>{
  expect(await ledger.reserve(4141,T,cap)).toMatchObject({ok:true});
  expect(await ledger.reserve(4141,T+20_000,cap)).toMatchObject({ok:false,reason:'minute'});
  expect((await ds.query(`SELECT count(*)::int n FROM assistant_token_ledger`))[0].n).toBe(1);
 });
 it('a refused third call inserts no row',async()=>{
  expect(await ledger.reserve(4141,T,cap)).toMatchObject({ok:true});
  expect(await ledger.reserve(4141,T+120_000,cap)).toMatchObject({ok:true});
  expect(await ledger.reserve(4141,T+240_000,cap)).toMatchObject({ok:false,reason:'calls'});
  expect((await ds.query(`SELECT count(*)::int n FROM assistant_token_ledger`))[0].n).toBe(2);
 });
});
