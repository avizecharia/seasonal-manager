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
(url?describe:describe.skip)('local server reference recovery, mocked provider only',()=>{
 let mockScope:ManagedActionScope|null=null,mockCandidate:unknown=null,mockCalls=0,mockNow=Date.now();
 let root:DataSource,ds:DataSource,app:any,base:string,conv:number;let prior:NodeJS.ProcessEnv;const schema='actionhttp_'+Date.now();
 const call=async(path:string,body?:unknown,header?:Record<string,string>)=>{const r=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:header??{'content-type':'application/json','x-proposal-request':'1',cookie:'sid='+signSession(11)},...(body===undefined?{}:{body:JSON.stringify(body)})});return{status:r.status,body:await r.json()};};
 const interpret=(text:string)=>call('/assistant/actions/'+conv+'/interpret',{text,currentSeasonId:1,requestId:randomUUID()});
 const confirm=(r:any)=>call('/assistant/actions/review/'+r.confirmationId+'/confirm',{fingerprint:r.fingerprint});
 beforeAll(async()=>{prior={...process.env};root=new DataSource({type:'postgres',url});await root.initialize();await root.query(`CREATE SCHEMA "${schema}"`);Object.assign(process.env,{DB_SCHEMA:schema,SITE_NAME:'seasonal-manager-dev',ASSISTANT_ACTIONS_ENABLED:'1',AUTH_SECRET:'local-only-action-http-synthetic-key-123456',ASSISTANT_ENGINE_ENABLED:'0',ASSISTANT_SCOPED_READ_ENABLED:'1',SEED_DEMO:'false'});const{AppModule}=await import('../app.module');const mod=await Test.createTestingModule({imports:[AppModule]}).overrideProvider(MANAGED_ACTION_INTERPRETER).useFactory({inject:[PostgresTokenLedger],factory:(ledger:PostgresTokenLedger)=>new ManagedActionCandidateInterpreter(ledger,()=>mockScope,()=>"local_mock_only_not_a_provider_key",()=>process.env,async()=>{mockCalls++;return {ok:true,status:200,headers:{get:()=>null},body: new ReadableStream<Uint8Array>({start(c){c.enqueue(Buffer.from(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify((mockCandidate as any)?.a?mockCandidate:strictModelFixture(mockCandidate as ActionModelEnvelope))}}]})));c.close();}}), text:async()=>JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify((mockCandidate as any)?.a?mockCandidate:strictModelFixture(mockCandidate as ActionModelEnvelope))}}]})};},()=>mockNow)}).compile();app=mod.createNestApplication();app.setGlobalPrefix('api');await app.listen(0,'127.0.0.1');ds=mod.get(DataSource);await ds.query('INSERT INTO app_user(id,email,"passwordHash",role,"mustChangePassword") VALUES(11,$1,$2,$3,false)',['actions@example.invalid','not-a-login','user']);await seedFixtures(ds,11);await ds.query('INSERT INTO assistant_scoped_read_scope(owner,enabled,since_ms,until_ms,season_ids) VALUES(11,true,$1,$2,$3)',[Date.now()-1000,Date.now()+600000,[1,2]]);base=(await app.getUrl())+'/api';});
 const registerScope=()=>ds.transaction(async m=>{const now=Date.now();const snapshot=await assistantBusinessSnapshot(m,11);await m.query('INSERT INTO assistant_action_synthetic_scope(owner,enabled,free,since_ms,until_ms,max_commits,commit_count,snapshot_hash,conversations,created_at,updated_at) VALUES(11,true,true,$1,$2,20,0,$3,$4,$1,$1) ON CONFLICT(owner) DO UPDATE SET enabled=true,free=true,since_ms=EXCLUDED.since_ms,until_ms=EXCLUDED.until_ms,max_commits=20,commit_count=0,snapshot_hash=EXCLUDED.snapshot_hash,conversations=EXCLUDED.conversations',[now-1000,now+600000,snapshot,[conv]]);});
 beforeEach(async()=>{conv=(await call('/assistant/conversations',{})).body.id;await registerScope();});
 afterAll(async()=>{await app?.close();await root.query(`DROP SCHEMA "${schema}" CASCADE`);await root.destroy();process.env=prior;});

 const f=(path:string,value:string|number|null,evidence=String(value))=>({path,value,evidence});
 const sale={kind:'sale.create',fields:[f('customer','לקוח דמה'),f('mode','on_spot','במקום'),f('lines.0.product','לולב'),f('lines.0.cartons',1,'1 קרטון')]};
 const customer={kind:'customer.create',fields:[f('name','לקוח דמה')]},product={kind:'product.create',fields:[f('name','לולב')]};
 const text='צור מכירה במקום ללקוח בשם "לקוח דמה" עבור מוצר בשם "לולב", 1 קרטון';
 const enable=(message:string,candidates:unknown[])=>{const now=Date.now()+mockCalls*61000;mockNow=now;mockCandidate={outcome:'propose',candidates};mockScope={enabled:true,site:'seasonal-manager-dev',campaign:'general_action_candidates',freeVerified:true,zdrVerified:true,ownerId:11,since:now-1000,until:now+60000,budgetSince:INTERPRET_EFFORT_SINCE,maxCalls:3,conversations:[conv],syntheticPayloads:[JSON.stringify({message})]};};
 it('same action conversation saves then reads live inventory/summary without provider and preserves pending review',async()=>{
  await ds.query('INSERT INTO customer("userId",name) VALUES(11,$1)',['לקוח דמה']);await registerScope();
  enable(text,[customer,product,sale]);const preview=await interpret(text);expect(preview.body.review.items).toHaveLength(1);mockScope=null;const calls=mockCalls;
  const beforeRead=await ds.transaction(m=>assistantBusinessSnapshot(m,11));
  const readPayload={text:'תציג מלאי של 2026',currentSeasonId:1,requestId:randomUUID()};
  const ambiguous=await call('/assistant/actions/'+conv+'/interpret',readPayload);expect(ambiguous.body.transport).toBe('local_read');expect(ambiguous.body.reply).toContain('לאיזו עונה');expect(ambiguous.body.preserveReview).toBe(true);
  expect((await call('/assistant/actions/'+conv+'/interpret',readPayload)).body.reply).toBe(ambiguous.body.reply);
  const clarify=await interpret('ארבעת המינים 2026');expect(clarify.body.transport).toBe('local_read');expect(clarify.body.reply).toContain('לולב');
  expect(await ds.transaction(m=>assistantBusinessSnapshot(m,11))).toBe(beforeRead);
  expect((await call('/assistant/actions/review/'+preview.body.review.confirmationId)).body.fingerprint).toBe(preview.body.review.fingerprint);
  expect((await confirm(preview.body.review)).status).toBe(201);
  const inventory=await interpret('תציג מלאי של ארבעת המינים 2026');expect(inventory.body.reply).not.toContain('לולב');expect(inventory.body.transport).toBe('local_read');
  const summary=await interpret('תן סיכום של ארבעת המינים 2026');expect(summary.body.reply).toContain('2,250');expect(summary.body.transport).toBe('local_read');
  const mixed=await interpret('תציג מלאי של ארבעת המינים 2026 ; צור לקוח בשם אין לשמור');expect(mixed.body.transport).toBe('local_read');expect(mixed.body.review).toBeUndefined();expect((await ds.query('SELECT count(*)::int n FROM customer WHERE name=$1',['אין לשמור']))[0].n).toBe(0);
  expect(mockCalls).toBe(calls);
  await ds.query('INSERT INTO app_user(id,email,"passwordHash",role,"mustChangePassword") VALUES(12,$1,$2,$3,false)',['read-other@example.invalid','not-login','user']);
  const other=await call('/assistant/actions/'+conv+'/interpret',{text:'תן סיכום',currentSeasonId:1,requestId:randomUUID()},{'content-type':'application/json','x-proposal-request':'1',cookie:'sid='+signSession(12)});expect(other.status).toBeGreaterThanOrEqual(400);expect(JSON.stringify(other.body)).not.toContain('2,250');
 });
 it('read unavailable never falls through to parser/provider or destroys pending review',async()=>{
  const pending=await interpret('הוסף ספק בשם ספק ממתין');expect(pending.body.review.items).toHaveLength(1);mockScope=null;const calls=mockCalls;await ds.query('UPDATE assistant_scoped_read_scope SET enabled=false');
  const out=await interpret('תן סיכום');expect(out.status).toBe(503);expect(out.body.review).toBeUndefined();expect(mockCalls).toBe(calls);expect((await call('/assistant/actions/review/'+pending.body.review.confirmationId)).body.fingerprint).toBe(pending.body.review.fingerprint);
  await ds.query('UPDATE assistant_scoped_read_scope SET enabled=true');
 });
 it('independent mixed reverse order and blocked owned scope preserve original action context without provider',async()=>{
 const pending=await interpret('הוסף ספק בשם ספק מוגן');expect(pending.body.review).toBeDefined();mockScope=null;const calls=mockCalls;
 const before=await ds.transaction(m=>assistantBusinessSnapshot(m,11));const contextBefore=await ds.query('SELECT actions,pending,updated_at FROM assistant_action_context WHERE owner=11 AND conversation=$1',[conv]);
 for(const text of ['צור לקוח בשם אסור לשמור ; תן סיכום','תציג מלאי ; מחק מוצר לולב']){const out=await interpret(text);expect(out.body.transport).toBe('local_read');expect(out.body.review).toBeUndefined();expect(out.body.reply).not.toContain('2,250');expect(out.body.reply).not.toContain('לולב');expect(out.body.preserveReview).toBe(true);}
 expect(await ds.query('SELECT actions,pending,updated_at FROM assistant_action_context WHERE owner=11 AND conversation=$1',[conv])).toEqual(contextBefore);
 expect((await call('/assistant/actions/review/'+pending.body.review.confirmationId)).body.fingerprint).toBe(pending.body.review.fingerprint);expect(await ds.transaction(m=>assistantBusinessSnapshot(m,11))).toBe(before);expect(mockCalls).toBe(calls);
 });

});
