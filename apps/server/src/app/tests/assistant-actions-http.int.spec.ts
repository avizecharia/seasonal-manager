import type {ActionModelEnvelope} from '../Assistant/Actions/AssistantAction.candidate';
import {mechanicalActionWireExample as strictModelFixture} from '../Assistant/Actions/AssistantAction.mechanical-wire';
import {MECHANICAL_FORMAT as COMPACT_STRICT_FORMAT,MECHANICAL_SYSTEM as COMPACT_STRICT_SYSTEM} from '../Assistant/Actions/AssistantAction.mechanical-wire';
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
(url?describe:describe.skip)('shared actions through actual AppModule HTTP',()=>{
 let mockScope:ManagedActionScope|null=null,mockCandidate:unknown=null,mockCalls=0,mockNow=Date.now();
 let root:DataSource,ds:DataSource,app:any,base:string,conv:number;let prior:NodeJS.ProcessEnv;const schema='actionhttp_'+Date.now();
 const call=async(path:string,body?:unknown,header?:Record<string,string>)=>{const r=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:header??{'content-type':'application/json','x-proposal-request':'1',cookie:'sid='+signSession(11)},...(body===undefined?{}:{body:JSON.stringify(body)})});return{status:r.status,body:await r.json()};};
 const interpret=(text:string)=>call('/assistant/actions/'+conv+'/interpret',{text,currentSeasonId:1,requestId:randomUUID()});
 const confirm=(r:any)=>call('/assistant/actions/review/'+r.confirmationId+'/confirm',{fingerprint:r.fingerprint});
 beforeAll(async()=>{prior={...process.env};root=new DataSource({type:'postgres',url});await root.initialize();await root.query(`CREATE SCHEMA "${schema}"`);Object.assign(process.env,{DB_SCHEMA:schema,SITE_NAME:'seasonal-manager-dev',ASSISTANT_ACTIONS_ENABLED:'1',AUTH_SECRET:'local-only-action-http-synthetic-key-123456',ASSISTANT_ENGINE_ENABLED:'0',SEED_DEMO:'false'});const{AppModule}=await import('../app.module');const mod=await Test.createTestingModule({imports:[AppModule]}).overrideProvider(MANAGED_ACTION_INTERPRETER).useFactory({inject:[PostgresTokenLedger],factory:(ledger:PostgresTokenLedger)=>new ManagedActionCandidateInterpreter(ledger,()=>mockScope,()=>"local_mock_only_not_a_provider_key",()=>process.env,async()=>{mockCalls++;return {ok:true,status:200,headers:{get:()=>null},body: new ReadableStream<Uint8Array>({start(c){c.enqueue(Buffer.from(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify(strictModelFixture(mockCandidate as ActionModelEnvelope))}}]})));c.close();}}), text:async()=>JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify(strictModelFixture(mockCandidate as ActionModelEnvelope))}}]})};},()=>mockNow)}).compile();app=mod.createNestApplication();app.setGlobalPrefix('api');await app.listen(0,'127.0.0.1');ds=mod.get(DataSource);await ds.query('INSERT INTO app_user(id,email,"passwordHash",role,"mustChangePassword") VALUES(11,$1,$2,$3,false)',['actions@example.invalid','not-a-login','user']);await seedFixtures(ds,11);base=(await app.getUrl())+'/api';});
 const registerScope=()=>ds.transaction(async m=>{const now=Date.now();const snapshot=await assistantBusinessSnapshot(m,11);await m.query('INSERT INTO assistant_action_synthetic_scope(owner,enabled,free,since_ms,until_ms,max_commits,commit_count,snapshot_hash,conversations,created_at,updated_at) VALUES(11,true,true,$1,$2,20,0,$3,$4,$1,$1) ON CONFLICT(owner) DO UPDATE SET enabled=true,free=true,since_ms=EXCLUDED.since_ms,until_ms=EXCLUDED.until_ms,max_commits=20,commit_count=0,snapshot_hash=EXCLUDED.snapshot_hash,conversations=EXCLUDED.conversations',[now-1000,now+600000,snapshot,[conv]]);});
 beforeEach(async()=>{conv=(await call('/assistant/conversations',{})).body.id;await registerScope();});
 afterAll(async()=>{await app?.close();await root.query(`DROP SCHEMA "${schema}" CASCADE`);await root.destroy();process.env=prior;});
 it('authenticates, previews without write, confirms once and recovers',async()=>{
  const[c]=await ds.query('INSERT INTO customer("userId",name) VALUES(11,$1) RETURNING id',['לקוח דמה']);await registerScope();
  expect((await call('/assistant/actions/status')).body.enabled).toBe(true);
  const actions=[{kind:'payment.customer',input:{seasonId:1,customerId:c.id,method:'cash',amount:22,paidAt:Date.now()}}];
  expect((await call('/assistant/actions/'+conv+'/review',{requestId:randomUUID(),actions},{'content-type':'application/json',cookie:'sid='+signSession(11)})).status).toBe(403);
  expect((await call('/assistant/actions/'+conv+'/review',{requestId:randomUUID(),actions},{'content-type':'application/json','x-proposal-request':'1',cookie:'sid='+signSession(11),origin:'https://unrelated.example.invalid'})).status).toBe(403);
  const review=await call('/assistant/actions/'+conv+'/review',{requestId:randomUUID(),actions});expect(review.status).toBe(201);expect((await ds.query('SELECT count(*)::int n FROM payment'))[0].n).toBe(0);expect(review.body.items[0].data.amount).toBe(22);
  const first=await confirm(review.body);expect(first.status).toBe(201);expect((await confirm(review.body)).body).toEqual(first.body);expect((await ds.query('SELECT count(*)::int n FROM payment'))[0].n).toBe(1);expect((await call('/assistant/actions/review/'+review.body.confirmationId)).body.receipt).toEqual(first.body);
 });
 it('uses the real Hebrew parser, shows all contact fields and commits only on the separate button',async()=>{
  const out=await interpret('הוסף לקוח חדש בשם יוסי דמה טלפון 050-1234567 מייל qa@example.invalid');expect(out.status).toBe(201);expect(out.body.review.items[0].data).toMatchObject({name:'יוסי דמה',phone:'050-1234567',email:'qa@example.invalid'});expect((await ds.query('SELECT count(*)::int n FROM customer WHERE name=$1',['יוסי דמה']))[0].n).toBe(0);
  const typed=await interpret('כן');expect(typed.status).toBe(201);expect(typed.body.reply).toContain('לא שומר');expect((await ds.query('SELECT count(*)::int n FROM customer WHERE name=$1',['יוסי דמה']))[0].n).toBe(0);expect((await confirm(out.body.review)).status).toBe(409);expect((await confirm(typed.body.review)).status).toBe(201);
 });
 it('keeps clarification through a new HTTP request and changes only the requested amount',async()=>{
  const ask=await interpret('לקוח דמה שילם 50 שקל');expect(ask.body.review).toBeUndefined();expect(ask.body.reply).toContain('שיטה');
  const supplied=await interpret('במזומן');expect(supplied.body.review.items[0].data).toMatchObject({amount:50,method:'cash'});
  const edit=await interpret('הסכום הוא 70 שקל');expect(edit.body.review.items[0].data).toMatchObject({amount:70,method:'cash'});expect((await confirm(supplied.body.review)).status).toBe(409);expect((await confirm(edit.body.review)).status).toBe(201);
 });
 it('previews dependent catalog writes without saving and rolls the entire mixed group back',async()=>{
  const out=await interpret('הוסף ספק בשם שמעון דמה ; הוסף מוצר בשם הדס דמה מחיר 12 אצל שמעון דמה');expect(out.status).toBe(201);expect(out.body.review.items).toHaveLength(2);expect(out.body.review.items[1].data).toMatchObject({name:'הדס דמה',basePrice:12,supplier:'שמעון דמה'});expect((await ds.query('SELECT count(*)::int n FROM supplier WHERE name=$1',['שמעון דמה']))[0].n).toBe(0);expect((await confirm(out.body.review)).status).toBe(201);
  const invalid=await call('/assistant/actions/'+conv+'/review',{requestId:randomUUID(),actions:[{kind:'supplier.create',ref:'sup',input:{name:'לא נשמר ספק'}},{kind:'product.create',input:{name:'לא נשמר מוצר',seasonId:999999,supplierId:{$ref:'sup'},basePrice:3}}]});expect(invalid.status).toBe(400);expect((await ds.query('SELECT count(*)::int n FROM supplier WHERE name=$1',['לא נשמר ספק']))[0].n).toBe(0);
 });
 it('rejects an understood subset of a mixed unsupported request and decline clears its context',async()=>{
  const mixed=await interpret('הוסף לקוח בשם לקוח תערובת ; תעשה לי קפה');expect(mixed.body.review).toBeUndefined();expect((await ds.query('SELECT count(*)::int n FROM customer WHERE name=$1',['לקוח תערובת']))[0].n).toBe(0);
  const out=await interpret('הוסף לקוח בשם לקוח ביטול');expect(out.body.review).toBeDefined();await call('/assistant/actions/review/'+out.body.review.confirmationId+'/cancel',{});expect((await confirm(out.body.review)).status).toBe(409);expect((await interpret('כן')).body.review).toBeUndefined();
 });
 it('passes mocked provider transport through strict decoder, owned resolvers, real core review and explicit commit',async()=>{
  const text='הוסף ספק בשם ספק דמה מודל ; הוסף מוצר בשם מוצר דמה מודל מחיר 17 אצל ספק דמה מודל';
  const f=(path:string,value:unknown,evidence=String(value))=>({path,value,evidence});
  mockCandidate={outcome:'propose',candidates:[{kind:'supplier.create',fields:[f('name','ספק דמה מודל')]},{kind:'product.create',fields:[f('name','מוצר דמה מודל'),f('supplier','ספק דמה מודל'),f('basePrice',17,'מחיר 17')]}]};
  const now=Date.now();mockNow=now;mockScope={enabled:true,site:'seasonal-manager-dev',campaign:'general_action_candidates',freeVerified:true,zdrVerified:true,ownerId:11,since:now-1000,until:now+60000,budgetSince:INTERPRET_EFFORT_SINCE,maxCalls:3,conversations:[conv],syntheticPayloads:[JSON.stringify({message:text})]};
  try{const out=await interpret(text);expect(out.status).toBe(201);expect(out.body.transport).toBe('external_live');expect(mockCalls).toBe(1);expect(out.body.review.items).toHaveLength(2);expect(out.body.review.items[1].data).toMatchObject({name:'מוצר דמה מודל',supplier:'ספק דמה מודל',basePrice:17});expect((await ds.query('SELECT count(*)::int n FROM supplier WHERE name=$1',['ספק דמה מודל']))[0].n).toBe(0);const correction=await interpret('מייל changed@example.invalid');expect(correction.body.transport).toBe('none');expect(correction.body.review.items[0].data.email).toBe('changed@example.invalid');expect(mockCalls).toBe(1);expect((await confirm(out.body.review)).status).toBe(409);expect((await confirm(correction.body.review)).status).toBe(201);expect((await ds.query('SELECT count(*)::int n FROM product WHERE name=$1',['מוצר דמה מודל']))[0].n).toBe(1);}finally{mockScope=null;}
 });
 it('rejects the genuine shortened-name failure as a whole group before preview or write',async()=>{
  await ds.query('DELETE FROM assistant_token_ledger');const text='הוסף לקוח בשם לקוח דמה מוצע טלפון 050-0000000 מייל proposed@example.invalid';const now=Date.now()+183000;mockNow=now;mockCandidate={outcome:'propose',candidates:[{kind:'customer.create',fields:[{path:'name',value:'לקוח דמה',evidence:'לקוח דמה'},{path:'phone',value:'050-0000000',evidence:'050-0000000'},{path:'email',value:'proposed@example.invalid',evidence:'proposed@example.invalid'}]}]};mockScope={enabled:true,site:'seasonal-manager-dev',campaign:'general_action_candidates',freeVerified:true,zdrVerified:true,ownerId:11,since:now-1000,until:now+60000,budgetSince:INTERPRET_EFFORT_SINCE,maxCalls:3,conversations:[conv],syntheticPayloads:[JSON.stringify({message:text})]};
  try{const out=await interpret(text);expect(out.status).toBe(201);expect(out.body.review).toBeUndefined();expect(out.body.reply).toContain('בדיקות השרת לא אפשרו לאמת התאמה יחידה');expect((await ds.query('SELECT count(*)::int n FROM customer WHERE name=$1',['לקוח דמה מוצע']))[0].n).toBe(0);}finally{mockScope=null;}
 });

 it('drops a whole managed candidate group when later literal evidence is invented, without local fallback',async()=>{
  const text='הוסף לקוח בשם לקוח דמה מודל';const now=Date.now()+244000;mockNow=now;mockCandidate={outcome:'propose',candidates:[{kind:'customer.create',fields:[{path:'name',value:'לקוח דמה מודל',evidence:'לקוח דמה מודל'}]},{kind:'supplier.create',fields:[{path:'name',value:'שם מומצא',evidence:'שם מומצא'}]}]};mockScope={enabled:true,site:'seasonal-manager-dev',campaign:'general_action_candidates',freeVerified:true,zdrVerified:true,ownerId:11,since:now-1000,until:now+60000,budgetSince:INTERPRET_EFFORT_SINCE,maxCalls:3,conversations:[conv],syntheticPayloads:[JSON.stringify({message:text})]};
  try{const out=await interpret(text);expect(out.status).toBe(201);expect(out.body.transport).toBe('external_live');expect(out.body.review).toBeUndefined();expect((await ds.query('SELECT count(*)::int n FROM customer WHERE name=$1',['לקוח דמה מודל']))[0].n).toBe(0);}finally{mockScope=null;}
 });

 it('wires the registered default model interpreter in the real unmodified AppModule',async()=>{
  const {AppModule}=await import('../app.module');const defaultModule=await Test.createTestingModule({imports:[AppModule]}).compile();try{const real=defaultModule.get(MANAGED_ACTION_INTERPRETER);expect(real).toBeInstanceOf(RegisteredActionInterpreter);await real.prepare({ownerId:11,conversationId:conv,text:'unregistered private text'});expect(real.enabled({ownerId:11,conversationId:conv,text:'unregistered private text'})).toBe(false);}finally{await defaultModule.close();}
 });

 it('loads registered exact synthetic model roster, denies arbitrary content and revocation before disclosure',async()=>{
  const text='הוסף לקוח בשם לקוח דמה רשום';const input={ownerId:11,conversationId:conv,text};const now=Date.now();const env={SITE_NAME:'seasonal-manager-dev',ASSISTANT_ACTIONS_ENABLED:'1',ASSISTANT_ACTION_MODEL_ENABLED:'1',GROQ_API_KEY:'mock-only-registration'};
  let calls=0;const registered=new RegisteredActionInterpreter(ds,new PostgresTokenLedger(ds),()=>env,()=>now+366000,async()=>{calls++;return {ok:true,status:200,headers:{get:()=>null},body: new ReadableStream<Uint8Array>({start(c){c.enqueue(Buffer.from(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify(strictModelFixture({outcome:'clarify',reason:'missing',reasonCode:'missing_required'}))}}]})));c.close();}}), text:async()=>JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify(strictModelFixture({outcome:'clarify',reason:'missing',reasonCode:'missing_required'}))}}]})};});
  await registered.prepare(input);expect(registered.enabled(input)).toBe(false);
  await ds.query('INSERT INTO assistant_action_model_scope(owner,conversation,enabled,free,zdr,since_ms,until_ms,payloads) VALUES(11,$1,true,true,true,$2,$3,$4)',[conv,now-1000,now+600000,JSON.stringify([JSON.stringify({message:text})])]);
  await registered.prepare(input);expect(registered.enabled(input)).toBe(true);expect(registered.enabled({...input,text:text+' private detail'})).toBe(false);expect(registered.enabled({...input,conversationId:conv+1})).toBe(false);
  await registered.interpret(input);expect(calls).toBe(1);env.ASSISTANT_ACTION_MODEL_ENABLED='0';expect(registered.enabled(input)).toBe(false);env.ASSISTANT_ACTION_MODEL_ENABLED='1';
  await ds.query('UPDATE assistant_action_model_scope SET enabled=false WHERE owner=11');await expect(registered.interpret(input)).rejects.toThrow();expect(calls).toBe(1);
  await ds.query('UPDATE assistant_action_model_scope SET enabled=true WHERE owner=11');await ds.query('UPDATE assistant_action_synthetic_scope SET enabled=false WHERE owner=11');await expect(registered.interpret(input)).rejects.toThrow();expect(calls).toBe(1);
 });

 it('enforces real synthetic policy at review and commit without provider calls or writes',async()=>{
  await ds.query('UPDATE assistant_action_synthetic_scope SET enabled=false WHERE owner=11');const denied=await interpret('הוסף לקוח בשם לקוח מדיניות');expect(denied.status).toBe(503);await registerScope();
  const r=await interpret('הוסף לקוח בשם לקוח מדיניות');expect(r.body.review).toBeDefined();await ds.query('UPDATE assistant_action_synthetic_scope SET enabled=false WHERE owner=11');expect((await confirm(r.body.review)).status).toBe(503);expect((await ds.query('SELECT count(*)::int n FROM customer WHERE name=$1',['לקוח מדיניות']))[0].n).toBe(0);
  await registerScope();await ds.query('UPDATE customer SET notes=$1 WHERE "userId"=11',['synthetic manual drift']);expect((await interpret('הוסף לקוח בשם לקוח חריגה')).status).toBe(503);
 });

 it('registers source handoff in actual AppModule and rejects direct source-kind action laundering',async()=>{
  const [{id:source}]=await ds.query('INSERT INTO assistant_conversation("userId",title,"createdAt","updatedAt",kind) VALUES(11,$1,1,1,$2) RETURNING id',['Source','supplier_proposal']);const raw=await call('/assistant/actions/'+source+'/review',{requestId:randomUUID(),actions:[{kind:'supplier.create',input:{name:'לא עוקף מקור'}}]});expect(raw.status).toBe(409);const routed=await call('/assistant/actions/from-proposal/'+source+'/review',{requestId:randomUUID(),revision:0});expect(routed.status).toBe(503);expect((await ds.query('SELECT count(*)::int n FROM supplier WHERE name=$1',['לא עוקף מקור']))[0].n).toBe(0);
 });

});
