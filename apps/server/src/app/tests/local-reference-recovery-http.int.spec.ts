import {strictModelFixture} from './strict-action-model.fixture';
import {COMPACT_STRICT_FORMAT,COMPACT_STRICT_SYSTEM} from '../Assistant/Actions/AssistantAction.strict-wire';
import {RegisteredActionInterpreter} from '../Assistant/Actions/AssistantAction.registration';
import { assistantBusinessSnapshot } from '../Assistant/Actions/AssistantAction.core';
import { ManagedActionCandidateInterpreter, ManagedActionScope } from '../Assistant/Actions/AssistantAction.interpreter';
import { MANAGED_ACTION_INTERPRETER } from '../Assistant/Actions/AssistantAction.router';
import { PostgresTokenLedger } from '../Assistant/Helpers/Assistant.ledger';
import { INTERPRET_EFFORT_SINCE } from '../Assistant/Helpers/GroqProposal.transport';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { randomUUID } from 'crypto';
import { signSession } from '../Auth/Helpers/Auth.helpers';
import { seedFixtures } from './fixtures';
const url=process.env.DATABASE_URL;
(url?describe:describe.skip)('local server reference recovery, mocked provider only',()=>{
 let mockScope:ManagedActionScope|null=null,mockCandidate:unknown=null,mockCalls=0,mockNow=Date.now();
 let root:DataSource,ds:DataSource,app:any,base:string,conv:number;let prior:NodeJS.ProcessEnv;const schema='actionhttp_'+Date.now();
 const call=async(path:string,body?:unknown,header?:Record<string,string>)=>{const r=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:header??{'content-type':'application/json','x-proposal-request':'1',cookie:'sid='+signSession(11)},...(body===undefined?{}:{body:JSON.stringify(body)})});return{status:r.status,body:await r.json()};};
 const interpret=(text:string)=>call('/assistant/actions/'+conv+'/interpret',{text,currentSeasonId:1,requestId:randomUUID()});
 const confirm=(r:any)=>call('/assistant/actions/review/'+r.confirmationId+'/confirm',{fingerprint:r.fingerprint});
 beforeAll(async()=>{prior={...process.env};root=new DataSource({type:'postgres',url});await root.initialize();await root.query(`CREATE SCHEMA "${schema}"`);Object.assign(process.env,{DB_SCHEMA:schema,SITE_NAME:'seasonal-manager-dev',ASSISTANT_ACTIONS_ENABLED:'1',AUTH_SECRET:'local-only-action-http-synthetic-key-123456',ASSISTANT_ENGINE_ENABLED:'0',SEED_DEMO:'false'});const{AppModule}=await import('../app.module');const mod=await Test.createTestingModule({imports:[AppModule]}).overrideProvider(MANAGED_ACTION_INTERPRETER).useFactory({inject:[PostgresTokenLedger],factory:(ledger:PostgresTokenLedger)=>new ManagedActionCandidateInterpreter(ledger,()=>mockScope,()=>"local_mock_only_not_a_provider_key",()=>process.env,async()=>{mockCalls++;return {ok:true,status:200,headers:{get:()=>null},text:async()=>JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify((mockCandidate as any)?.a?mockCandidate:strictModelFixture(mockCandidate))}}]}),body:new ReadableStream<Uint8Array>({start(c){c.enqueue(Buffer.from(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify((mockCandidate as any)?.a?mockCandidate:strictModelFixture(mockCandidate))}}]})));c.close();}})};},()=>mockNow)}).compile();app=mod.createNestApplication();app.setGlobalPrefix('api');await app.listen(0,'127.0.0.1');ds=mod.get(DataSource);await ds.query('INSERT INTO app_user(id,email,"passwordHash",role,"mustChangePassword") VALUES(11,$1,$2,$3,false)',['actions@example.invalid','not-a-login','user']);await seedFixtures(ds,11);base=(await app.getUrl())+'/api';});
 const registerScope=()=>ds.transaction(async m=>{const now=Date.now();const snapshot=await assistantBusinessSnapshot(m,11);await m.query('INSERT INTO assistant_action_synthetic_scope(owner,enabled,free,since_ms,until_ms,max_commits,commit_count,snapshot_hash,conversations,created_at,updated_at) VALUES(11,true,true,$1,$2,20,0,$3,$4,$1,$1) ON CONFLICT(owner) DO UPDATE SET enabled=true,free=true,since_ms=EXCLUDED.since_ms,until_ms=EXCLUDED.until_ms,max_commits=20,commit_count=0,snapshot_hash=EXCLUDED.snapshot_hash,conversations=EXCLUDED.conversations',[now-1000,now+600000,snapshot,[conv]]);});
 beforeEach(async()=>{conv=(await call('/assistant/conversations',{})).body.id;await registerScope();});
 afterAll(async()=>{await app?.close();await root.query(`DROP SCHEMA "${schema}" CASCADE`);await root.destroy();process.env=prior;});

 const f=(path:string,value:string|number|null,evidence=String(value))=>({path,value,evidence});
 const sale={kind:'sale.create',fields:[f('customer','לקוח דמה'),f('mode','on_spot','במקום'),f('lines.0.product','לולב'),f('lines.0.cartons',1,'1 קרטון')]};
 const customer={kind:'customer.create',fields:[f('name','לקוח דמה')]},product={kind:'product.create',fields:[f('name','לולב')]};
 const text='צור מכירה במקום ללקוח בשם "לקוח דמה" עבור מוצר בשם "לולב", 1 קרטון';
 const enable=(message:string,candidates:unknown[])=>{const now=Date.now()+mockCalls*61000;mockNow=now;mockCandidate={outcome:'propose',candidates};mockScope={enabled:true,site:'seasonal-manager-dev',campaign:'general_action_candidates',freeVerified:true,zdrVerified:true,ownerId:11,since:now-1000,until:now+60000,budgetSince:INTERPRET_EFFORT_SINCE,maxCalls:3,conversations:[conv],syntheticPayloads:[JSON.stringify({message})]};};
 it('returns only intended sale review, no preconfirm writes, explicit atomic save and retry',async()=>{
  await ds.query('INSERT INTO customer("userId",name) VALUES(11,$1)',['לקוח דמה']);await registerScope();
  enable(text,[customer,product,sale]);const before=await ds.transaction(m=>assistantBusinessSnapshot(m,11));
  const out=await interpret(text);expect(out.status).toBe(201);if(!out.body.review)throw Error(JSON.stringify({body:out.body,calls:mockCalls}));expect(out.body.review?.items.map((i:any)=>i.kind)).toEqual(['sale.create']);
  expect(await ds.transaction(m=>assistantBusinessSnapshot(m,11))).toBe(before);
  expect(out.body.review.items[0].data.lines).toEqual([{product:'לולב',cartonId:3,quantity:50,unitPrice:45,boxPrice:null}]);
  expect(out.body.review.items[0].data).toMatchObject({linesSaved:1,inventoryUnitsRemoved:50,total:2250});
  const review=out.body.review;const saved=await confirm(review);expect(saved.status).toBe(201);expect((await confirm(review)).body).toEqual(saved.body);
  expect((await ds.query('SELECT count(*)::int n FROM customer WHERE name=$1',['לקוח דמה']))[0].n).toBe(1);
  expect((await ds.query('SELECT count(*)::int n FROM product WHERE name=$1',['לולב']))[0].n).toBe(1);
  expect((await ds.query('SELECT count(*)::int n FROM sale'))[0].n).toBe(1);expect((await ds.query('SELECT "boxId",quantity FROM sale'))).toEqual([{boxId:3,quantity:50}]);expect(mockCalls).toBe(1);mockScope=null;
 });
 it('explicit create collision is not silently removed',async()=>{
  for(const message of ['צור לקוח בשם "לקוח דמה" ; '+text]){
   const cs=message.includes('לא קיים')?[{...customer,fields:[f('name','לא קיים')]},product,{...sale,fields:sale.fields.map(v=>v.path==='customer'?f('customer','לא קיים'):v)}]:[customer,product,sale];
   enable(message,cs);const before=await ds.transaction(m=>assistantBusinessSnapshot(m,11));const out=await interpret(message);
   expect(out.body.review).toBeUndefined();expect(await ds.transaction(m=>assistantBusinessSnapshot(m,11))).toBe(before);
  }mockScope=null;
 });
 it('malformed nested product placeholders stay blocked before review and saving',async()=>{
  enable(text,[customer,{...product,fields:[...product.fields,f('supplier',null,''),f('basePrice',null,'')]},sale]);
  mockCandidate={a:[{k:'customer.create',f:[{p:'name',v:'לקוח דמה',e:'לקוח דמה'}]},{k:'product.create',f:[{p:'name',v:'לולב',e:'לולב'},{p:'supplier',v:null,e:''},{p:'basePrice',v:null,e:''}]},{k:'sale.create',f:sale.fields.map(v=>({p:v.path,v:v.value,e:v.evidence}))}],c:'ok'};
  const before=await ds.transaction(m=>assistantBusinessSnapshot(m,11));const callsBefore=mockCalls;const out=await interpret(text);
  expect(mockCalls).toBe(callsBefore+1);expect(out.body.reply).toContain('תשובת המודל לא עברה');expect(out.body.review).toBeUndefined();expect(await ds.transaction(m=>assistantBusinessSnapshot(m,11))).toBe(before);mockScope=null;
 });
});
