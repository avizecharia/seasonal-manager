import {AddAssistantQaSuccessor1764100012000} from './historical-migrations/1764100012000-AddAssistantQaSuccessor';
import {AddAssistantExplicitOperationsCampaign1764100011000} from './historical-migrations/1764100011000-AddAssistantExplicitOperationsCampaign';
import {AddAssistantMechanicalFactsCampaign1764100010000} from './historical-migrations/1764100010000-AddAssistantMechanicalFactsCampaign';
import {AddAssistantLiteralEvidenceCampaign1764100009000} from './historical-migrations/1764100009000-AddAssistantLiteralEvidenceCampaign';
import {AddAssistantIntactProtocolCampaign1764100008000} from './historical-migrations/1764100008000-AddAssistantIntactProtocolCampaign';
import {AddAssistantEvidenceScopedCampaign1764100007000} from './historical-migrations/1764100007000-AddAssistantEvidenceScopedCampaign';
import {AddAssistantPromptRepairedCampaign1764100006000} from './historical-migrations/1764100006000-AddAssistantPromptRepairedCampaign';
import {mechanicalActionWireExample} from '../Assistant/Actions/AssistantAction.mechanical-wire';
import {strictModelFixture} from './strict-action-model.fixture';
import {MECHANICAL_FORMAT as COMPACT_STRICT_FORMAT,MECHANICAL_SYSTEM as COMPACT_STRICT_SYSTEM} from '../Assistant/Actions/AssistantAction.mechanical-wire';
import {FINAL18_CAMPAIGN,FINAL18_ROSTER_SHA256,LEDGER_HISTORY_COLUMNS,ledgerHistorySha256} from '../Assistant/Helpers/Assistant.final18-v11-qa';
import {promptTokenBound} from '../Assistant/Helpers/GroqAssistant.engine';
import {AddAssistantCapturedCampaign1764100005000} from './historical-migrations/1764100005000-AddAssistantCapturedCampaign';
import {Test} from '@nestjs/testing';
import {DataSource,Migration,MigrationExecutor} from 'typeorm';
import {randomUUID} from 'crypto';
import {signSession} from '../Auth/Helpers/Auth.helpers';
import {seedFixtures} from './fixtures';
import {assistantBusinessSnapshot} from '../Assistant/Actions/AssistantAction.core';
import {ACTION_DIRECT_SYSTEM} from '../Assistant/Actions/AssistantAction.candidate';
import {RegisteredActionInterpreter} from '../Assistant/Actions/AssistantAction.registration';
import {MANAGED_ACTION_INTERPRETER} from '../Assistant/Actions/AssistantAction.router';
const url=process.env.DATABASE_URL;
(url?describe:describe.skip)('registered alternate-entry invariants, all provider responses mocked',()=>{
 jest.setTimeout(60000);let rawOverride:any;let clock:jest.SpyInstance,localNow:number|undefined;let root:DataSource,ds:DataSource,app:any,base:string,conv:number,schema='final18_'+Date.now()+'_'+Math.floor(Math.random()*1e6),prior:NodeJS.ProcessEnv,originalFetch:typeof fetch,currentText:string,envelope:any,calls:number,afterProvider:(()=>Promise<unknown>)|undefined;
 const request=async(path:string,body:any)=>{const r=await originalFetch(base+path,{method:'POST',headers:{'content-type':'application/json','x-proposal-request':'1',cookie:'sid='+signSession(11)},body:JSON.stringify(body)});return {status:r.status,body:await r.json()};};
 beforeEach(async()=>{
  prior={...process.env};const realNow=Date.now.bind(Date);localNow=undefined;clock=jest.spyOn(Date,'now').mockImplementation(()=>localNow??realNow());originalFetch=global.fetch;calls=0;afterProvider=undefined;rawOverride=undefined;root=new DataSource({type:'postgres',url});await root.initialize();await root.query(`CREATE SCHEMA "${schema}"`);
  Object.assign(process.env,{DB_SCHEMA:schema,SITE_NAME:'seasonal-manager-dev',ASSISTANT_ACTIONS_ENABLED:'1',ASSISTANT_ACTION_MODEL_ENABLED:'1',GROQ_API_KEY:'mock-only-never-network',AUTH_SECRET:'local-only-model-safety-key-123456',ASSISTANT_ENGINE_ENABLED:'0',SEED_DEMO:'false'});
  global.fetch=async(input:any,init?:any)=>{
   if(String(input)!=='https://api.groq.com/openai/v1/chat/completions')return originalFetch(input,init);
   calls++;expect(calls).toBe(1);const body=JSON.parse(init.body);expect(body.model).toBe('openai/gpt-oss-120b');expect(body.max_completion_tokens).toBe(700);expect(body.messages).toEqual([{role:'system',content:COMPACT_STRICT_SYSTEM},{role:'user',content:JSON.stringify({message:currentText})}]);
   await afterProvider?.();return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify(rawOverride??strictModelFixture(envelope))}}],usage:{prompt_tokens:900,completion_tokens:300,total_tokens:1200}}),{status:200});
  };
  const {AppModule}=await import('../app.module');const mod=await Test.createTestingModule({imports:[AppModule]}).compile();expect(mod.get(MANAGED_ACTION_INTERPRETER)).toBeInstanceOf(RegisteredActionInterpreter);app=mod.createNestApplication();app.setGlobalPrefix('api');await app.listen(0,'127.0.0.1');base=await app.getUrl()+'/api';ds=mod.get(DataSource);const captured=ds.createQueryRunner();try{await new MigrationExecutor(ds,captured).executeMigration(new Migration(undefined,1764100005000,'AddAssistantCapturedCampaign1764100005000',new AddAssistantCapturedCampaign1764100005000()));await new MigrationExecutor(ds,captured).executeMigration(new Migration(undefined,1764100006000,'AddAssistantPromptRepairedCampaign1764100006000',new AddAssistantPromptRepairedCampaign1764100006000()));await new MigrationExecutor(ds,captured).executeMigration(new Migration(undefined,1764100007000,'AddAssistantEvidenceScopedCampaign1764100007000',new AddAssistantEvidenceScopedCampaign1764100007000()));await new MigrationExecutor(ds,captured).executeMigration(new Migration(undefined,1764100008000,'AddAssistantIntactProtocolCampaign1764100008000',new AddAssistantIntactProtocolCampaign1764100008000()));await new MigrationExecutor(ds,captured).executeMigration(new Migration(undefined,1764100009000,'AddAssistantLiteralEvidenceCampaign1764100009000',new AddAssistantLiteralEvidenceCampaign1764100009000()));await new MigrationExecutor(ds,captured).executeMigration(new Migration(undefined,1764100010000,'AddAssistantMechanicalFactsCampaign1764100010000',new AddAssistantMechanicalFactsCampaign1764100010000()));await new MigrationExecutor(ds,captured).executeMigration(new Migration(undefined,1764100011000,'AddAssistantExplicitOperationsCampaign1764100011000',new AddAssistantExplicitOperationsCampaign1764100011000()));await new MigrationExecutor(ds,captured).executeMigration(new Migration(undefined,1764100012000,'AddAssistantQaSuccessor1764100012000',new AddAssistantQaSuccessor1764100012000()));}finally{await captured.release();}await ds.query('INSERT INTO app_user(id,email,"passwordHash",role,"mustChangePassword") VALUES(11,$1,$2,$3,false)',['model-safety@example.invalid','not-a-login','user']);await seedFixtures(ds,11);await ds.query('INSERT INTO customer("userId",name) VALUES(11,$1)',['לקוח דמה']);conv=(await request('/assistant/conversations',{})).body.id;
 });
 afterEach(async()=>{global.fetch=originalFetch;await app?.close();await root.query(`DROP SCHEMA "${schema}" CASCADE`);await root.destroy();clock.mockRestore();process.env=prior;});
 async function scope(text:string){const now=Date.now(),snapshot=await ds.transaction(m=>assistantBusinessSnapshot(m,11));await ds.query('INSERT INTO assistant_action_synthetic_scope(owner,enabled,free,since_ms,until_ms,max_commits,snapshot_hash,conversations,created_at,updated_at) VALUES(11,true,true,$1,$2,10,$3,$4,$1,$1)',[now-1000,now+1199000,snapshot,[conv]]);await ds.query('INSERT INTO assistant_action_model_scope(owner,conversation,enabled,free,zdr,since_ms,until_ms,payloads) VALUES(11,$1,true,true,true,$2,$3,$4)',[conv,now-1000,now+1199000,JSON.stringify([JSON.stringify({message:text})])]);}

 const P=' של 320 שקלים בהעברה בנקאית בתאריך 2026-11-21';
 const pay=(k:string,party:string)=>({kind:k,fields:[{path:k==='payment.supplier'?'supplier':'customer',value:party,evidence:party},{path:'amount',value:320,evidence:'320 שקלים'},{path:'method',value:'bank_transfer',evidence:'העברה בנקאית'},{path:'paidAt',value:'2026-11-21',evidence:'2026-11-21'}]});
 const cc=(n:string)=>({kind:'customer.create',fields:[{path:'name',value:n,evidence:n},{path:'phone',value:'0501234567',evidence:'0501234567'}]});
 const run=async(text:string,cands:any[],seed:{c?:string[];s?:string[]})=>{
  for(const n of seed.c??[])await ds.query('INSERT INTO customer("userId",name) VALUES(11,$1)',[n]);
  for(const n of seed.s??[])await ds.query('INSERT INTO supplier("userId",name) VALUES(11,$1)',[n]);
  currentText=text;envelope={outcome:'propose',candidates:cands};await scope(text);const before=await ds.transaction(m=>assistantBusinessSnapshot(m,11));
  const out=await request('/assistant/actions/'+conv+'/interpret',{text,currentSeasonId:1,requestId:randomUUID()});expect(calls).toBe(1);
  const kinds=out.body.review?.items?.map((i:any)=>i.kind)??null;const after=await ds.transaction(m=>assistantBusinessSnapshot(m,11));expect(after).toBe(before);
  return {status:out.status,kinds,clar:out.body.reply??out.body.status};
 };
 const log=(k:string,v:any)=>require('fs').appendFileSync('/tmp/a5-realdb-out.jsonl',JSON.stringify({k,...v})+'\n');
 it('REALDB same-turn create customer X + existing supplier X: unlabeled payment rejected',async()=>{
  const r=await run('צור לקוח חדש בשם אבי לוי עם טלפון 0501234567. רשום תשלום לאבי לוי'+P,[cc('אבי לוי'),pay('payment.supplier','אבי לוי')],{s:['אבי לוי']});log('sameturn_unlabeled',r);expect(r.kinds).toBeNull();
 });
 it('REALDB same-turn create customer X + existing supplier X: לספק accepted',async()=>{
  const r=await run('צור לקוח חדש בשם אבי לוי עם טלפון 0501234567. רשום תשלום לספק אבי לוי'+P,[cc('אבי לוי'),pay('payment.supplier','אבי לוי')],{s:['אבי לוי']});log('sameturn_role',r);expect(r.kinds).toEqual(['customer.create','payment.supplier']);
 });
 it('CANDIDATE glued party: clarification with role-word/quote guidance, no write, nothing proposed',async()=>{
  const g=await run('רשום תשלום לאבי לוי'+P,[pay('payment.supplier','אבי לוי')],{s:['אבי לוי']});log('glued_supplier',g);expect(g.kinds).toBeNull();expect(String(g.clar)).toContain('לספק אבי לוי');expect(String(g.clar)).toContain('במרכאות');expect(String(g.clar)).toContain('לא נשמר שינוי עסקי');
 });
 it('CANDIDATE glued Miron: clarification',async()=>{
  const m=await run('רשום תשלום מירון כהן'+P,[pay('payment.customer','ירון כהן')],{c:['ירון כהן']});log('miron',m);expect(m.kinds).toBeNull();expect(String(m.clar)).toContain('מלקוח דנה כהן');
 });
 it('CANDIDATE quoted Miron form resolves',async()=>{
  const q=await run('רשום תשלום מ"ירון כהן"'+P,[pay('payment.customer','ירון כהן')],{c:['ירון כהן']});expect(q.kinds).toEqual(['payment.customer']);
 });
 it('REALDB baseline positives case2 supplier and case1 customer',async()=>{
  const a=await run('רשום תשלום לספק אבי לוי'+P,[pay('payment.supplier','אבי לוי')],{s:['אבי לוי']});log('case2',a);expect(a.kinds).toEqual(['payment.supplier']);
 });
 it('REALDB quoted role-only does not authorize same-name payment',async()=>{
  const r=await run('רשום תשלום "ספק" אבי לוי'+P,[pay('payment.supplier','אבי לוי')],{c:['אבי לוי'],s:['אבי לוי']});log('quoted_role_only',r);expect(r.kinds).toBeNull();
 });
 it('REALDB quoted party with role outside passes',async()=>{
  const r=await run('רשום תשלום לספק בשם "אבי לוי"'+P,[pay('payment.supplier','אבי לוי')],{c:['אבי לוי'],s:['אבי לוי']});log('quoted_party_role_outside',r);expect(r.kinds).toEqual(['payment.supplier']);
 });
 it('REALDB quoted opposite direction: paid-to text, customer candidate rejected',async()=>{
  const r=await run('רשום תשלום "לאבי לוי"'+P,[pay('payment.customer','אבי לוי')],{c:['אבי לוי']});log('quoted_opp_customer',r);expect(r.kinds).toBeNull();
 });
 it('REALDB quoted opposite direction: received-from text, supplier candidate rejected',async()=>{
  const r=await run('קיבלתי תשלום מ"אבי לוי"'+P,[pay('payment.supplier','אבי לוי')],{s:['אבי לוי']});log('quoted_opp_supplier',r);expect(r.kinds).toBeNull();
 });
 it('REALDB glued-prefix: single-quote received-from supplier cand',async()=>{
  const r=await run("קיבלתי תשלום מ'אבי לוי'"+P,[pay('payment.supplier','אבי לוי')],{s:['אבי לוי']});log('glued single-quote received-from supplier cand',r);expect(r.kinds).toBeNull();
 });
 it('REALDB glued-prefix: geresh received-from supplier cand',async()=>{
  const r=await run('קיבלתי תשלום מ׳אבי לוי׳'+P,[pay('payment.supplier','אבי לוי')],{s:['אבי לוי']});log('glued geresh received-from supplier cand',r);expect(r.kinds).toBeNull();
 });
 it('REALDB glued-prefix: gershayim paid-to customer cand',async()=>{
  const r=await run('רשום תשלום ל״אבי לוי״'+P,[pay('payment.customer','אבי לוי')],{c:['אבי לוי']});log('glued gershayim paid-to customer cand',r);expect(r.kinds).toBeNull();
 });
 it('REALDB glued-prefix: single-quote paid-to customer cand',async()=>{
  const r=await run("רשום תשלום ל'אבי לוי'"+P,[pay('payment.customer','אבי לוי')],{c:['אבי לוי']});log('glued single-quote paid-to customer cand',r);expect(r.kinds).toBeNull();
 });
 it('REALDB glued-prefix: curly-quote received-from supplier cand (fail-closed overblock)',async()=>{
  const r=await run('קיבלתי תשלום מ“אבי לוי”'+P,[pay('payment.supplier','אבי לוי')],{s:['אבי לוי']});log('glued curly-quote received-from supplier cand (fail-closed overblock)',r);expect(r.kinds).toBeNull();
 });
 it('REALDB glued-prefix: single-quoted party even with role word outside (fail-closed overblock, same on v6)',async()=>{
  const r=await run("רשום תשלום לספק בשם 'אבי לוי'"+P,[pay('payment.supplier','אבי לוי')],{s:['אבי לוי']});log('glued single-quoted party even with role word outside (fail-closed overblock, same on v6)',r);expect(r.kinds).toBeNull();
 });
});
