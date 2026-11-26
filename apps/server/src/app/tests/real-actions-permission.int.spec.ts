import {mechanicalActionWireExample as strictModelFixture,MECHANICAL_FORMAT as COMPACT_STRICT_FORMAT} from '../Assistant/Actions/AssistantAction.mechanical-wire';
import {Logger} from '@nestjs/common';
import {Test} from '@nestjs/testing';
import {DataSource} from 'typeorm';
import {randomUUID} from 'crypto';
import {signSession} from '../Auth/Helpers/Auth.helpers';
import {seedFixtures} from './fixtures';
import {assistantBusinessSnapshot} from '../Assistant/Actions/AssistantAction.core';
import {REAL_QWEN_ACTION_PROFILE,RegisteredActionInterpreter} from '../Assistant/Actions/AssistantAction.registration';
import {MANAGED_ACTION_INTERPRETER} from '../Assistant/Actions/AssistantAction.router';
jest.setTimeout(45000);
const url=process.env.DATABASE_URL;
const sharedPermissionSchema='realpermission_'+Date.now();
const f=(path:string,value:any,evidence=String(value))=>({path,value,evidence});
const target=(kind:string,label:string)=>({kind,target:{label,evidence:label},fields:[]});
/** Real AppModule HTTP + registered scopes + strict decoder/core. Network only is mocked.
 * Each test owns a fresh disposable schema, including its OWN mock token ledger. */
(url?describe:describe.skip).each([undefined,REAL_QWEN_ACTION_PROFILE])('distinct real-account permission with synthetic data only profile %s',(profile)=>{
 const schema=sharedPermissionSchema;let root:DataSource,ds:DataSource,app:any,base:string,conv:number,prior:NodeJS.ProcessEnv;
 let afterProvider:(()=>Promise<void>)|undefined;let candidate:any,calls=0;let originalFetch:typeof fetch;let mockNow:number,clock:jest.SpyInstance;
 const request=async(path:string,body?:unknown)=>{const r=await originalFetch(base+path,{method:body===undefined?'GET':'POST',headers:{'content-type':'application/json','x-proposal-request':'1',cookie:'sid='+signSession(17)},...(body===undefined?{}:{body:JSON.stringify(body)})});return{status:r.status,body:await r.json()};};
 beforeEach(async()=>{
  prior={...process.env};originalFetch=global.fetch;calls=0;afterProvider=undefined;mockNow=Date.now();clock=jest.spyOn(Date,'now').mockImplementation(()=>mockNow);root=new DataSource({type:'postgres',url});await root.initialize();await root.query(`CREATE SCHEMA "${schema}"`);
  Object.assign(process.env,{DB_SCHEMA:schema,SITE_NAME:'seasonal-manager-dev',ASSISTANT_ACTIONS_ENABLED:'1',ASSISTANT_REAL_ACTIONS_ENABLED:'1',ASSISTANT_REAL_ACTION_OWNER:'17',ASSISTANT_REAL_ACTION_EMAIL:'registered@example.invalid',ASSISTANT_REAL_READ_ENABLED:'1',ASSISTANT_ACTION_MODEL_ENABLED:'1',GROQ_API_KEY:'mock-only-business-registration',AUTH_SECRET:'local-only-registered-business-key-123456',ASSISTANT_ENGINE_ENABLED:'0',SEED_DEMO:'false'});
  delete process.env.ASSISTANT_ACTION_DEV_MODEL_PROFILE;if(profile)process.env.ASSISTANT_REAL_ACTION_MODEL_PROFILE=profile;else delete process.env.ASSISTANT_REAL_ACTION_MODEL_PROFILE;
  global.fetch=async(input:any,init?:any)=>{if(String(input)!=='https://api.groq.com/openai/v1/chat/completions')return originalFetch(input,init);calls++;const body=JSON.parse(init.body);expect(body.model).toBe(profile?'qwen/qwen3.8-27b':'openai/gpt-oss-120b');expect(body.messages).toHaveLength(2);expect(Object.keys(JSON.parse(body.messages[1].content))).toEqual(['message']);expect(body.messages[1].content).not.toContain('PRIVATE_OLD_HISTORY');expect(body.response_format).toEqual(COMPACT_STRICT_FORMAT);await afterProvider?.();return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify(strictModelFixture({outcome:'propose',candidates:[candidate]}))}}]}),{status:200});};
  const{AppModule}=await import('../app.module');const mod=await Test.createTestingModule({imports:[AppModule]}).compile();expect(mod.get(MANAGED_ACTION_INTERPRETER)).toBeInstanceOf(RegisteredActionInterpreter);app=mod.createNestApplication();app.setGlobalPrefix('api');await app.listen(0,'127.0.0.1');base=await app.getUrl()+'/api';ds=mod.get(DataSource);
  await ds.query('INSERT INTO app_user(id,email,"passwordHash",role,"mustChangePassword") VALUES(17,$1,$2,$3,false)',['registered@example.invalid','not-a-login','user']);await seedFixtures(ds,17);await ds.query('INSERT INTO customer("userId",name) VALUES(17,$1)',['לקוח דמה']);conv=(await request('/assistant/conversations',{})).body.id;await ds.query('INSERT INTO assistant_real_action_permission(owner,account_email,site,enabled,free,zdr,submitted_text_only,explicit_review,accepted_at,approval_source,since_ms,until_ms) VALUES(17,$1,$2,true,true,true,true,true,$3,$4,$3,$5)',['registered@example.invalid','seasonal-manager-dev',mockNow-1000,'synthetic-test-approval-reference',mockNow+86400000]);
 });
 afterEach(async()=>{global.fetch=originalFetch;clock.mockRestore();await app?.close();await root.query(`DROP SCHEMA "${schema}" CASCADE`);await root.destroy();process.env=prior;});
 async function run(text:string,c:any,verify:(r:any)=>void){
  candidate=c;if(calls)mockNow+=61000;const now=Date.now(),snapshot=await ds.transaction(m=>assistantBusinessSnapshot(m,17));
  // Only the mock clock advances. No ledger history is rewritten or pruned.
  const beforeCalls=calls;const out=await request('/assistant/actions/'+conv+'/interpret',{text,currentSeasonId:1,requestId:randomUUID()});expect(out.status).toBe(201);expect(out.body.transport).toBe('external_live');expect(calls).toBe(beforeCalls+1);if(!out.body.review)throw Error(JSON.stringify({kind:c.kind,body:out.body}));expect(out.body.review.items).toHaveLength(1);verify(out.body.review.items[0]);expect(await ds.transaction(m=>assistantBusinessSnapshot(m,17))).toBe(snapshot);
  const r=out.body.review;const committed=await request('/assistant/actions/review/'+r.confirmationId+'/confirm',{fingerprint:r.fingerprint});expect(committed.status).toBe(201);expect((await request('/assistant/actions/review/'+r.confirmationId+'/confirm',{fingerprint:r.fingerprint})).body).toEqual(committed.body);expect(calls).toBe(beforeCalls+1);return committed.body;
 }
 it('accepts new arbitrary messages without synthetic rosters; isolated rollback then explicit commit/replay',async()=>{
  await ds.query('INSERT INTO assistant_message("userId","conversationId",role,content,"clientMessageId","createdAt") VALUES(17,$1,$2,$3,$4,$5)',[conv,'user','PRIVATE_OLD_HISTORY',randomUUID(),mockNow-5000]);
  await ds.query('UPDATE assistant_real_action_permission SET until_ms=NULL');for(const name of ['לקוח היתר ראשון','לקוח היתר שני'])await run('הוסף לקוח בשם '+name,{kind:'customer.create',fields:[f('name',name)]},r=>expect(r.data.name).toBe(name));
  expect((await ds.query('SELECT count(*)::int n FROM assistant_action_model_scope'))[0].n).toBe(0);expect((await ds.query('SELECT count(*)::int n FROM assistant_action_synthetic_scope'))[0].n).toBe(0);expect(calls).toBe(2);
 });
 it('no grant, revoked grant, identity mismatch, expired grant, free/ZDR/disclosure/review missing deny before network',async()=>{
  candidate={kind:'customer.create',fields:[f('name','אסור')]};
  for(const mutation of ["enabled=false","free=false","zdr=false","submitted_text_only=false","explicit_review=false","account_email='wrong@example.invalid'","until_ms="+(mockNow-1)]){
   try{await ds.query('UPDATE assistant_real_action_permission SET '+mutation);const out=await request('/assistant/actions/'+conv+'/interpret',{text:'הוסף לקוח בשם אסור',currentSeasonId:1,requestId:randomUUID()});expect(out.body.review).toBeUndefined();expect(calls).toBe(0);}finally{await ds.query("UPDATE assistant_real_action_permission SET enabled=true,free=true,zdr=true,submitted_text_only=true,explicit_review=true,account_email='registered@example.invalid',until_ms=$1",[mockNow+86400000]);}
  }
  await ds.query('DELETE FROM assistant_real_action_permission');const out=await request('/assistant/actions/'+conv+'/interpret',{text:'הוסף לקוח בשם אסור',currentSeasonId:1,requestId:randomUUID()});expect(out.body.review).toBeUndefined();expect(calls).toBe(0);expect((await request('/assistant/status')).body.enabled).toBe(false);
 });
 it.each([800,801])('overlong input %s gives truthful local guidance without provider, review or business write',async length=>{
  const snapshot=await ds.transaction(m=>assistantBusinessSnapshot(m,17));const out=await request('/assistant/actions/'+conv+'/interpret',{text:(length===800?'\u0001'.repeat(800):'א'.repeat(length)),currentSeasonId:1,requestId:randomUUID()});
  expect(out.status).toBe(201);expect(out.body.transport).toBe('none');expect(out.body.review).toBeUndefined();expect(out.body.reply).toContain('לא נשלחה ל-AI');expect(out.body.reply).toContain('בלי להשמיט');expect(out.body.reply).not.toContain('מאוחר');expect(calls).toBe(0);expect((await ds.query('SELECT count(*)::int n FROM assistant_token_ledger'))[0].n).toBe(0);expect(await ds.transaction(m=>assistantBusinessSnapshot(m,17))).toBe(snapshot);
 });
 it('provider failure logs only allowlisted non-content fields and cannot create review/write',async()=>{
  const marker='PRIVATE_SUBMITTED_GENERATED_SECRET',warn=jest.spyOn(Logger,'warn').mockImplementation(()=>{});
  global.fetch=async(input:any,init?:any)=>{if(String(input)!=='https://api.groq.com/openai/v1/chat/completions')return originalFetch(input,init);calls++;return new Response(JSON.stringify({error:{code:'json_validate_failed',type:'invalid_request_error',message:marker,failed_generation:marker,param:marker}}),{status:400});};
  try{const before=await ds.transaction(m=>assistantBusinessSnapshot(m,17));const out=await request('/assistant/actions/'+conv+'/interpret',{text:'הוסף לקוח בשם בדיקת אבחון',currentSeasonId:1,requestId:randomUUID()});expect(out.status).toBe(201);expect(out.body.review).toBeUndefined();expect(calls).toBe(1);expect(await ds.transaction(m=>assistantBusinessSnapshot(m,17))).toBe(before);expect(warn).toHaveBeenCalledWith({event:'assistant_provider_error',httpStatus:400,structure:'error_object',providerCode:'json_validate_failed',providerType:'invalid_request_error'},'AssistantActions');expect(JSON.stringify(warn.mock.calls)).not.toContain(marker);expect((await ds.query('SELECT state FROM assistant_token_ledger'))).toEqual([{state:'failed'}]);}finally{warn.mockRestore();}
 });
 it('revocation after preview blocks confirm atomically',async()=>{
  candidate={kind:'customer.create',fields:[f('name','לקוח לא לשמור')]};const before=await ds.transaction(m=>assistantBusinessSnapshot(m,17));const out=await request('/assistant/actions/'+conv+'/interpret',{text:'הוסף לקוח בשם "לקוח לא לשמור"',currentSeasonId:1,requestId:randomUUID()});expect(out.body.review).toBeDefined();await ds.query('UPDATE assistant_real_action_permission SET enabled=false');const r=out.body.review;expect((await request('/assistant/actions/review/'+r.confirmationId+'/confirm',{fingerprint:r.fingerprint})).status).not.toBe(201);expect(await ds.transaction(m=>assistantBusinessSnapshot(m,17))).toBe(before);
 });
 it('parallel configured owner and other owner cannot share selected model, grant or result',async()=>{
  await ds.query('INSERT INTO app_user(id,email,"passwordHash",role,"mustChangePassword") VALUES(18,$1,$2,$3,false)',['other@example.invalid','not-a-login','user']);await seedFixtures(ds,18);const otherConv=(await ds.query('INSERT INTO assistant_conversation("userId",kind,title,"createdAt","updatedAt") VALUES(18,$1,$2,$3,$3) RETURNING id',['assistant','other',mockNow]))[0].id;
  const before17=await ds.transaction(m=>assistantBusinessSnapshot(m,17)),before18=await ds.transaction(m=>assistantBusinessSnapshot(m,18));candidate={kind:'customer.create',fields:[f('name','לקוח מקביל')]};
  const [own,other]=await Promise.all([request('/assistant/actions/'+conv+'/interpret',{text:'הוסף לקוח בשם "לקוח מקביל"',currentSeasonId:1,requestId:randomUUID()}),originalFetch(base+'/assistant/actions/'+otherConv+'/interpret',{method:'POST',headers:{'content-type':'application/json','x-proposal-request':'1',cookie:'sid='+signSession(18)},body:JSON.stringify({text:'הוסף לקוח בשם "לקוח מקביל"',currentSeasonId:1,requestId:randomUUID()})})]);
  expect(own.body.review?.items.map((x:any)=>x.kind)).toEqual(['customer.create']);expect((await other.json()).review).toBeUndefined();expect(calls).toBe(1);expect(await ds.transaction(m=>assistantBusinessSnapshot(m,17))).toBe(before17);expect(await ds.transaction(m=>assistantBusinessSnapshot(m,18))).toBe(before18);
 });
 it.each(['revoke','email','expire','selector','owner','historicalflag'])('live %s mutation during provider response prevents review and writes',async mode=>{
  candidate={kind:'customer.create',fields:[f('name','לקוח לא לשמור')]};const before=await ds.transaction(m=>assistantBusinessSnapshot(m,17));
  afterProvider=async()=>{if(mode==='revoke')await ds.query('UPDATE assistant_real_action_permission SET enabled=false');if(mode==='email')await ds.query("UPDATE assistant_real_action_permission SET account_email='mismatch@example.invalid'");if(mode==='expire')await ds.query('UPDATE assistant_real_action_permission SET until_ms=$1',[mockNow-1]);if(mode==='selector')process.env.ASSISTANT_REAL_ACTION_MODEL_PROFILE='unknown';if(mode==='owner')process.env.ASSISTANT_REAL_ACTION_OWNER='18';if(mode==='historicalflag')process.env.ASSISTANT_FINAL18_QA_ENABLED='1';};
  const out=await request('/assistant/actions/'+conv+'/interpret',{text:'הוסף לקוח בשם "לקוח לא לשמור"',currentSeasonId:1,requestId:randomUUID()});expect(out.body.review).toBeUndefined();expect(calls).toBe(1);expect(await ds.transaction(m=>assistantBusinessSnapshot(m,17))).toBe(before);
 });
 it('all owned-season local read families work without provider, fake labels, synthetic scope or ledger attempts',async()=>{
  expect((await request('/assistant/status')).body.enabled).toBe(true);
  for(const text of ['תן סיכום','מה המלאי','מכירות לפי חודש','מי חייב לי כסף','מלאי נמוך']){const out=await request('/assistant/conversations/'+conv+'/messages',{content:text,clientMessageId:randomUUID(),currentSeasonId:1});expect(out.status).toBe(201);expect(out.body.assistant.content).not.toContain('נתוני דמה');expect(out.body.assistant.content).not.toContain('לא הצלחתי');}
  expect(calls).toBe(0);expect((await ds.query('SELECT count(*)::int n FROM assistant_token_ledger'))[0].n).toBe(0);
  const other=await originalFetch(base+'/assistant/status',{headers:{cookie:'sid='+signSession(11)}});expect((await other.json()).enabled).toBe(false);
 });
 it('daily20 safety ceiling counts failed/old-campaign attempts, does not reset history, and no other account can use grant',async()=>{
  candidate={kind:'customer.create',fields:[f('name','לא נקרא')]};
  await ds.query('INSERT INTO assistant_token_ledger("atMs",reserved,actual,state,campaign_id) SELECT $1,1,1,$2,$3 FROM generate_series(1,20)',[mockNow-61000,'failed','closed_campaign_history']);
  const out=await request('/assistant/actions/'+conv+'/interpret',{text:'הוסף לקוח בשם לא נקרא',currentSeasonId:1,requestId:randomUUID()});expect(out.body.review).toBeUndefined();expect(calls).toBe(0);expect((await ds.query('SELECT count(*)::int n FROM assistant_token_ledger'))[0].n).toBe(20);
  process.env.ASSISTANT_REAL_ACTION_OWNER='18';expect((await request('/assistant/actions/status')).body.enabled).toBe(false);const again=await request('/assistant/actions/'+conv+'/interpret',{text:'הוסף לקוח בשם לא נקרא',currentSeasonId:1,requestId:randomUUID()});expect(again.status).toBe(403);expect(calls).toBe(0);
 });

});
