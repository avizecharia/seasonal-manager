import {DataSource} from 'typeorm';
import {PostgresTokenLedger,TOKENS_PER_MINUTE_CAP} from './Assistant.ledger';
import {GENERAL_ACTION_QUALIFICATION_ID} from '../Actions/AssistantAction.interpreter';
const url=process.env.DATABASE_URL;
/** Disposable schema: a new campaign still counts every earlier row, in any campaign, against the minute and day caps; 4th call refused. */
(url?describe:describe.skip)('new campaign shares the global minute and day caps',()=>{
 let ds:DataSource,ledger:PostgresTokenLedger;const T=1_800_000_000_000,cap={sinceMs:0,maxCalls:3,campaignId:GENERAL_ACTION_QUALIFICATION_ID};
 beforeAll(async()=>{ds=new DataSource({type:'postgres',url,schema:'ledgercampaign_'+Date.now()});await ds.initialize();
  await ds.query(`CREATE SCHEMA IF NOT EXISTS "${(ds.options as any).schema}"`);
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
 it('the spent v6 round (3 rows, one failed) never blocks v7 by calls; its tokens still count, and old rows cannot be reset',async()=>{
  const V6='general_action_synthetic_v6_20261126';
  await ds.query(`INSERT INTO assistant_token_ledger("atMs",reserved,actual,state,campaign_id) VALUES($1,4141,976,'done',$4),($2,4143,1055,'done',$4),($3,4203,NULL,'failed',$4)`,[T-150_000,T-75_000,T-5_000,V6]);
  expect(await ledger.reserve(4141,T,cap)).toMatchObject({ok:false,reason:'minute'});
  const ids:number[]=[];
  for(let i=0;i<3;i++){const r:any=await ledger.reserve([4141,4167,4293][i],T+70_000+i*70_000,cap);expect(r.ok).toBe(true);ids.push(r.id);}
  expect(await ledger.reserve(4141,T+70_000+3*70_000,cap)).toMatchObject({ok:false,reason:'calls'});
  const n=await ds.query(`SELECT count(*)::int n FROM assistant_token_ledger WHERE campaign_id=$1`,[V6]);expect(n[0].n).toBe(3);
 });
 it('day sum counts other campaigns and null-campaign rows',async()=>{
  await ds.query(`INSERT INTO assistant_token_ledger("atMs",reserved,actual,state,campaign_id) VALUES($1,99000,99000,'done',NULL)`,[T-3_600_000]);
  expect(await ledger.reserve(4141,T,cap)).toMatchObject({ok:false,reason:'day'});
 });
 it('three calls ~70 s apart pass; the 4th is refused with calls, failed rows still count',async()=>{
  const ids:number[]=[];
  for(let i=0;i<3;i++){const r:any=await ledger.reserve(4141,T+i*70_000,cap);expect(r.ok).toBe(true);ids.push(r.id);}
  await ledger.settle(ids[0],3000);await ledger.fail(ids[1]);await ledger.block(ids[2],0);
  expect(await ledger.reserve(4141,T+3*70_000,cap)).toMatchObject({ok:false,reason:'calls'});
  expect(TOKENS_PER_MINUTE_CAP).toBe(6000);
 });
 it('two calls inside one minute are refused by the minute cap',async()=>{
  expect(await ledger.reserve(4141,T,cap)).toMatchObject({ok:true});
  expect(await ledger.reserve(4141,T+20_000,cap)).toMatchObject({ok:false,reason:'minute'});
 });
});
