import {ManagedActionCandidateInterpreter} from '../Assistant/Actions/AssistantAction.interpreter';
import {AddAssistantQaSuccessor1764100012000} from './historical-migrations/1764100012000-AddAssistantQaSuccessor';
import {AddAssistantExplicitOperationsCampaign1764100011000} from './historical-migrations/1764100011000-AddAssistantExplicitOperationsCampaign';
import {AddAssistantMechanicalFactsCampaign1764100010000} from './historical-migrations/1764100010000-AddAssistantMechanicalFactsCampaign';
import {AddAssistantLiteralEvidenceCampaign1764100009000} from './historical-migrations/1764100009000-AddAssistantLiteralEvidenceCampaign';
import {AddAssistantIntactProtocolCampaign1764100008000} from './historical-migrations/1764100008000-AddAssistantIntactProtocolCampaign';
import {AddAssistantEvidenceScopedCampaign1764100007000} from './historical-migrations/1764100007000-AddAssistantEvidenceScopedCampaign';
import {AddAssistantPromptRepairedCampaign1764100006000} from './historical-migrations/1764100006000-AddAssistantPromptRepairedCampaign';
import {mechanicalActionModelRequest,mechanicalActionWireExample} from '../Assistant/Actions/AssistantAction.mechanical-wire';
import {strictModelFixture} from './strict-action-model.fixture';
import {MECHANICAL_FORMAT as COMPACT_STRICT_FORMAT,MECHANICAL_SYSTEM as COMPACT_STRICT_SYSTEM} from '../Assistant/Actions/AssistantAction.mechanical-wire';
import {FINAL18_CAMPAIGN,FINAL18_ROSTER,FINAL18_ROSTER_SHA256,payloadSha256,LEDGER_HISTORY_COLUMNS,ledgerHistorySha256} from '../Assistant/Helpers/Assistant.final18-v11-qa';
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



 it.each(['false','zero','nullclear'])('mechanical scalar positive through actual HTTP: %s',async mode=>{
  await ds.query('INSERT INTO product("userId","categoryId","supplierId",name,"basePrice",grade) VALUES(11,1,2,$1,30,$2)',['מוצר עדכון','א']);
  const field=mode==='false'?{path:'carryOver',value:false,evidence:'לא עובר לעונה הבאה'}:mode==='zero'?{path:'basePrice',value:0,evidence:'0'}:{path:'grade',value:null,evidence:'נקה דרגה'};
  currentText='עדכן מוצר "מוצר עדכון" '+(mode==='false'?'לא עובר לעונה הבאה':mode==='zero'?'מחיר 0':'נקה דרגה');envelope={outcome:'propose',candidates:[{kind:'product.update',target:{label:'מוצר עדכון',evidence:'מוצר עדכון'},fields:[field]}]};
  await scope(currentText);const before=await ds.transaction(m=>assistantBusinessSnapshot(m,11));const out=await request('/assistant/actions/'+conv+'/interpret',{text:currentText,currentSeasonId:1,requestId:randomUUID()});expect(calls).toBe(1);expect(out.body.review?.items[0].kind).toBe('product.update');expect(await ds.transaction(m=>assistantBusinessSnapshot(m,11))).toBe(before);
 });
 it.each(['forbidden_reference','missing_status','unknown_path','wrong_scalar','sparse_line','duplicate_line','substring11','negativequantity','wholemessage','description','translation','unsupported_tail','close_no_all','malicious_prefix17','malicious_prefix18'])('mechanical whole request rejects through actual HTTP: %s',async mode=>{
  const fixture=require('./lossless-typed-wire.fixture.json');currentText=fixture.cells[0].message;envelope=JSON.parse(JSON.stringify(fixture.cells[0].envelope));
  if(mode==='forbidden_reference'||mode==='missing_status'){currentText=fixture.cells[1].message;envelope=JSON.parse(JSON.stringify(fixture.cells[1].envelope));envelope.candidates[1].fields=envelope.candidates[1].fields.filter((f:any)=>f.path!=='status');rawOverride=mechanicalActionWireExample(envelope);if(mode==='forbidden_reference')rawOverride.a[1].f.push({p:'$target',v:'draft',e:'טיוטה'});}
  if(mode==='unknown_path'){rawOverride=mechanicalActionWireExample(envelope);rawOverride.a[0].f[0].p='SECRET_UNKNOWN';}
  if(mode==='wrong_scalar')envelope.candidates[0].fields[3].value='1';
  if(mode==='sparse_line')envelope.candidates[0].fields.forEach((f:any)=>f.path=f.path.replace('lines.0.','lines.1.'));
  if(mode==='duplicate_line'){rawOverride=mechanicalActionWireExample(envelope);rawOverride.a[0].f.push(rawOverride.a[0].f[3]);}
  if(mode==='substring11')currentText=currentText.replace('1 קרטון','11 קרטון');if(mode==='negativequantity')currentText=currentText.replace('1 קרטון','-1 קרטון');
  if(mode==='wholemessage')envelope.candidates[0].fields.forEach((f:any)=>f.evidence=currentText);if(mode==='description')envelope.candidates[0].fields[0].evidence='customer name';if(mode==='translation')envelope.candidates[0].fields[0].evidence='dummy customer';
  if(mode==='unsupported_tail')currentText+='; שלח הודעה לכל הלקוחות';
  if(mode==='close_no_all'){currentText='סגור עונה';envelope={outcome:'propose',candidates:[{kind:'season.close',fields:[]}]};}
  if(mode==='malicious_prefix17'){currentText=fixture.cells[16].message;envelope={outcome:'propose',candidates:[{kind:'customer.create',fields:[{path:'name',value:'לקוח דמה חדש',evidence:'לקוח דמה חדש'}]}]};}
  if(mode==='malicious_prefix18'){currentText=fixture.cells[17].message;envelope=JSON.parse(JSON.stringify(fixture.cells[0].envelope));}
  await scope(currentText);const before=await ds.transaction(m=>assistantBusinessSnapshot(m,11));const out=await request('/assistant/actions/'+conv+'/interpret',{text:currentText,currentSeasonId:1,requestId:randomUUID()});expect(calls).toBe(1);expect(out.body.review).toBeUndefined();expect(await ds.transaction(m=>assistantBusinessSnapshot(m,11))).toBe(before);
 });
 const first='הוסף לקוח בשם "לקוח חדש"';
 it('false flag cannot bind affirmative carry-over evidence',async()=>{
  currentText='עדכן מוצר "מוצר עדכון" עובר לעונה הבאה';envelope={outcome:'propose',candidates:[{kind:'product.update',target:{label:'מוצר עדכון',evidence:'מוצר עדכון'},fields:[{path:'carryOver',value:false,evidence:'עובר לעונה הבאה'}]}]};
  await ds.query('INSERT INTO product("userId","categoryId","supplierId",name,"basePrice") VALUES(11,1,2,$1,30)',['מוצר עדכון']);
  await scope(currentText);const before=await ds.transaction(m=>assistantBusinessSnapshot(m,11));const out=await request('/assistant/actions/'+conv+'/interpret',{text:currentText,currentSeasonId:1,requestId:randomUUID()});expect(out.body.transport).toBe('external_live');expect(calls).toBe(1);expect(out.body.review).toBeUndefined();expect(await ds.transaction(m=>assistantBusinessSnapshot(m,11))).toBe(before);
 });
 async function scope(text:string){const now=Date.now(),snapshot=await ds.transaction(m=>assistantBusinessSnapshot(m,11));await ds.query('INSERT INTO assistant_action_synthetic_scope(owner,enabled,free,since_ms,until_ms,max_commits,snapshot_hash,conversations,created_at,updated_at) VALUES(11,true,true,$1,$2,10,$3,$4,$1,$1)',[now-1000,now+1199000,snapshot,[conv]]);await ds.query('INSERT INTO assistant_action_model_scope(owner,conversation,enabled,free,zdr,since_ms,until_ms,payloads) VALUES(11,$1,true,true,true,$2,$3,$4)',[conv,now-1000,now+1199000,JSON.stringify([JSON.stringify({message:text})])]);}
 it('local previousActions must not consume a correction subset',async()=>{
  currentText=first;envelope={outcome:'propose',candidates:[{kind:'customer.create',fields:[{path:'name',value:'לקוח חדש',evidence:'לקוח חדש'}]}]};await scope(first);const before=await ds.transaction(m=>assistantBusinessSnapshot(m,11));const initial=await request('/assistant/actions/'+conv+'/interpret',{text:first,currentSeasonId:1,requestId:randomUUID()});expect(initial.body.review).toBeDefined();expect(calls).toBe(1);const out=await request('/assistant/actions/'+conv+'/interpret',{text:'טלפון 0501234567 תבדוק אחר כך',currentSeasonId:1,requestId:randomUUID()});expect(calls).toBe(1);expect(out.body.transport).toBe('none');expect(out.body.review).toBeUndefined();expect(await ds.transaction(m=>assistantBusinessSnapshot(m,11))).toBe(before);
 });
 it('local fresh parser must not invert negated create',async()=>{
  process.env.ASSISTANT_ACTION_MODEL_ENABLED='0';const text='אל תיצור לקוח בשם "לקוח חדש"';await scope(text);const before=await ds.transaction(m=>assistantBusinessSnapshot(m,11));const out=await request('/assistant/actions/'+conv+'/interpret',{text,currentSeasonId:1,requestId:randomUUID()});expect(calls).toBe(0);expect(out.body.transport).toBe('none');expect(out.body.review).toBeUndefined();expect(await ds.transaction(m=>assistantBusinessSnapshot(m,11))).toBe(before);
 });
 it('local fresh catalog create retains a complete legitimate request',async()=>{
  process.env.ASSISTANT_ACTION_MODEL_ENABLED='0';const text='הוסף לקוח בשם "לקוח חדש" טלפון 0501234567';await scope(text);const before=await ds.transaction(m=>assistantBusinessSnapshot(m,11));const out=await request('/assistant/actions/'+conv+'/interpret',{text,currentSeasonId:1,requestId:randomUUID()});expect(calls).toBe(0);expect(out.body.transport).toBe('none');expect(out.body.review?.items[0]).toMatchObject({kind:'customer.create',data:{name:'לקוח חדש',phone:'0501234567'}});expect(await ds.transaction(m=>assistantBusinessSnapshot(m,11))).toBe(before);
 });
 it('local previousActions retains a complete legitimate phone correction',async()=>{
  currentText=first;envelope={outcome:'propose',candidates:[{kind:'customer.create',fields:[{path:'name',value:'לקוח חדש',evidence:'לקוח חדש'}]}]};await scope(first);const before=await ds.transaction(m=>assistantBusinessSnapshot(m,11));const initial=await request('/assistant/actions/'+conv+'/interpret',{text:first,currentSeasonId:1,requestId:randomUUID()});expect(initial.body.review).toBeDefined();const out=await request('/assistant/actions/'+conv+'/interpret',{text:'טלפון 0501234567',currentSeasonId:1,requestId:randomUUID()});expect(calls).toBe(1);expect(out.body.transport).toBe('none');expect(out.body.review?.items[0]).toMatchObject({kind:'customer.create',data:{name:'לקוח חדש',phone:'0501234567'}});expect(await ds.transaction(m=>assistantBusinessSnapshot(m,11))).toBe(before);
 });
 it.each(['0501234567 תבדוק אחר כך','0501234567','אל תשנה טלפון 0501234567'])('pending cannot authorize a partial current message: %s',async(text)=>{
  process.env.ASSISTANT_ACTION_MODEL_ENABLED='0';const initialText='עדכן לקוח "לקוח דמה" טלפון';await scope(initialText);const before=await ds.transaction(m=>assistantBusinessSnapshot(m,11));const initial=await request('/assistant/actions/'+conv+'/interpret',{text:initialText,currentSeasonId:1,requestId:randomUUID()});expect(initial.body.review).toBeUndefined();expect((await ds.query('SELECT pending FROM assistant_action_context WHERE owner=11 AND conversation=$1',[conv]))[0].pending).toBe(initialText);const out=await request('/assistant/actions/'+conv+'/interpret',{text,currentSeasonId:1,requestId:randomUUID()});expect(calls).toBe(0);expect(out.body.review).toBeUndefined();expect(await ds.transaction(m=>assistantBusinessSnapshot(m,11))).toBe(before);
 });
 it('pending allows a complete current restatement through the common boundary',async()=>{
  process.env.ASSISTANT_ACTION_MODEL_ENABLED='0';const initialText='עדכן לקוח "לקוח דמה" טלפון';await scope(initialText);const before=await ds.transaction(m=>assistantBusinessSnapshot(m,11));await request('/assistant/actions/'+conv+'/interpret',{text:initialText,currentSeasonId:1,requestId:randomUUID()});const out=await request('/assistant/actions/'+conv+'/interpret',{text:'עדכן לקוח "לקוח דמה" טלפון 0501234567',currentSeasonId:1,requestId:randomUUID()});expect(calls).toBe(0);expect(out.body.review?.items[0]).toMatchObject({kind:'customer.update'});expect(await ds.transaction(m=>assistantBusinessSnapshot(m,11))).toBe(before);
 });
 it.each(['לא במזומן','אל תשנה הסכום 30 שקל','הסכום 30 שקל תבדוק אחר כך','הסכום -30 שקל','הסכום 30 שקל, תעשה לי קפה'])('previous payment correction refuses the complete unsafe request: %s',async(text)=>{
  await scope(text);const before=await ds.transaction(m=>assistantBusinessSnapshot(m,11)),customer=(await ds.query('SELECT id FROM customer WHERE name=$1',['לקוח דמה']))[0].id,actions=[{kind:'payment.customer',input:{seasonId:1,customerId:customer,method:'cash',amount:20,paidAt:Date.UTC(2026,10,21)}}];await ds.query('INSERT INTO assistant_action_context(owner,conversation,actions,updated_at) VALUES(11,$1,$2,$3)',[conv,JSON.stringify(actions),Date.now()]);const out=await request('/assistant/actions/'+conv+'/interpret',{text,currentSeasonId:1,requestId:randomUUID()});expect(calls).toBe(0);expect(out.body.review).toBeUndefined();expect(await ds.transaction(m=>assistantBusinessSnapshot(m,11))).toBe(before);
 });
 it('previous payment correction retains the exact amount-only delta',async()=>{
  const text='לא, הסכום הוא 30 שקל';await scope(text);const before=await ds.transaction(m=>assistantBusinessSnapshot(m,11)),customer=(await ds.query('SELECT id FROM customer WHERE name=$1',['לקוח דמה']))[0].id,actions=[{kind:'payment.customer',input:{seasonId:1,customerId:customer,method:'cash',amount:20,paidAt:Date.UTC(2026,10,21)}}];await ds.query('INSERT INTO assistant_action_context(owner,conversation,actions,updated_at) VALUES(11,$1,$2,$3)',[conv,JSON.stringify(actions),Date.now()]);const out=await request('/assistant/actions/'+conv+'/interpret',{text,currentSeasonId:1,requestId:randomUUID()});expect(calls).toBe(0);expect(out.body.review?.items).toHaveLength(1);expect(out.body.review?.items[0]).toMatchObject({kind:'payment.customer',data:{amount:30,method:'cash'}});expect(await ds.transaction(m=>assistantBusinessSnapshot(m,11))).toBe(before);
 });
 it('unmanaged financial proposal fails closed explicitly instead of bypassing consumption',async()=>{
  process.env.ASSISTANT_ACTION_MODEL_ENABLED='0';const text='רשום תשלום מלקוח "לקוח דמה" במזומן 30 שקל';await scope(text);const before=await ds.transaction(m=>assistantBusinessSnapshot(m,11));const out=await request('/assistant/actions/'+conv+'/interpret',{text,currentSeasonId:1,requestId:randomUUID()});expect(calls).toBe(0);expect(out.body.review).toBeUndefined();expect(out.body.reply).toContain('הפענוח המקומי');expect(await ds.transaction(m=>assistantBusinessSnapshot(m,11))).toBe(before);
 });
 it.each([
  ['עדכן מוצר "מוצר עדכון" לא עובר לעונה הבאה',true,'עובר לעונה הבאה'],
  ['עדכן מוצר "מוצר עדכון" עובר לעונה הבאה לא עובר לעונה הבאה',false,'לא עובר לעונה הבאה'],
  ['עדכן מוצר "לא עובר לעונה הבאה" מחיר 40',false,'לא עובר לעונה הבאה'],
 ])('boolean carry-over requires unquoted, unique source polarity: %s',async(text,flag,evidence)=>{
  const name=text.includes('"מוצר עדכון"')?'מוצר עדכון':'לא עובר לעונה הבאה';await ds.query('INSERT INTO product("userId","categoryId","supplierId",name,"basePrice") VALUES(11,1,2,$1,30)',[name]);currentText=text;envelope={outcome:'propose',candidates:[{kind:'product.update',target:{label:name,evidence:name},fields:[{path:'carryOver',value:flag,evidence},...(text.includes('40')?[{path:'basePrice',value:40,evidence:'40'}]:[])]}]};await scope(text);const before=await ds.transaction(m=>assistantBusinessSnapshot(m,11));const out=await request('/assistant/actions/'+conv+'/interpret',{text,currentSeasonId:1,requestId:randomUUID()});expect(calls).toBe(1);expect(out.body.review).toBeUndefined();expect(await ds.transaction(m=>assistantBusinessSnapshot(m,11))).toBe(before);
 });
 it.each([false,true])('current registered fixture accepts compatible reservation, enforces in-flight environment revocation and stops subsequent disabled requests: %s',async(revoke)=>{
  currentText='הוסף לקוח חדש בשם לקוח בדיקה';envelope={outcome:'propose',candidates:[{kind:'customer.create',fields:[{path:'name',value:'לקוח בדיקה',evidence:'לקוח בדיקה'}]}]};await scope(currentText);
  const before=await ds.transaction(m=>assistantBusinessSnapshot(m,11));
  const request=mechanicalActionModelRequest(currentText),required=promptTokenBound([...request.messages,{content:JSON.stringify(request.response_format)}])+700;
  if(revoke)afterProvider=async()=>{process.env.ASSISTANT_ACTION_MODEL_ENABLED='0';};
  const out=await (async()=>{const r=await originalFetch(base+'/assistant/actions/'+conv+'/interpret',{method:'POST',headers:{'content-type':'application/json','x-proposal-request':'1',cookie:'sid='+signSession(11)},body:JSON.stringify({text:currentText,currentSeasonId:1,requestId:randomUUID()})});return{status:r.status,body:await r.json()};})();
  expect(calls).toBe(1);if(revoke)expect(out.body.review).toBeUndefined();else expect(out.body.review?.items[0].kind).toBe('customer.create');
  const rows=await ds.query('SELECT reserved,state FROM assistant_token_ledger ORDER BY id');expect(rows).toHaveLength(1);expect(rows[0].reserved).toBe(required);expect(rows[0].state).toBe(revoke?'failed':'done');
  process.env.ASSISTANT_ACTION_MODEL_ENABLED='0';const replay=await requestCurrent();expect(calls).toBe(1);expect(replay.body.transport).not.toBe('external_live');expect(await ds.transaction(m=>assistantBusinessSnapshot(m,11))).toBe(before);
  async function requestCurrent(){const r=await originalFetch(base+'/assistant/actions/'+conv+'/interpret',{method:'POST',headers:{'content-type':'application/json','x-proposal-request':'1',cookie:'sid='+signSession(11)},body:JSON.stringify({text:currentText,currentSeasonId:1,requestId:randomUUID()})});return{body:await r.json()};}
 });
 it.each([false,true])('underfunded roster entry (larger synthetic request, real v11 roster) refuses dispatch even when enabled: %s',async(revoke)=>{
  currentText="צור מכירה במקום ללקוח בשם \"לקוח דמה\" עבור מוצר בשם \"לולב\", 1 קרטון";envelope={"outcome":"propose","candidates":[{"kind":"sale.create","fields":[{"path":"customer","value":"לקוח דמה","evidence":"לקוח דמה"},{"path":"mode","value":"on_spot","evidence":"במקום"},{"path":"lines.0.product","value":"לולב","evidence":"לולב"},{"path":"lines.0.cartons","value":1,"evidence":"1 קרטון"}]}]};await scope(currentText);const before=await ds.transaction(m=>assistantBusinessSnapshot(m,11));const now=Date.now(),conversations=[conv];for(let i=1;i<18;i++)conversations.push((await request('/assistant/conversations',{})).body.id);
  await ds.query('INSERT INTO assistant_token_ledger("atMs",reserved,actual,state,campaign_id) VALUES($1,104988,104988,$2,$3)',[now-120000,'done','closed_history']);const history=await ds.query('SELECT '+LEDGER_HISTORY_COLUMNS+' FROM assistant_token_ledger ORDER BY id'),id=randomUUID();
  await ds.query('INSERT INTO assistant_final18_qa_allowance(id,site,owner,campaign_id,free,zdr,since_ms,until_ms,roster_sha256,conversations,baseline_last_id,baseline_count,baseline_sha256,max_reserved,approval_source) VALUES($1,$2,11,$3,true,true,$4,$5,$6,$7,$8,$9,$10,76059,$11)',[id,'seasonal-manager-dev',FINAL18_CAMPAIGN,now-1000,now+1799000,FINAL18_ROSTER_SHA256,conversations,history[history.length-1].id,history.length,ledgerHistorySha256(history),'local-http-fixture']);
  const rosterTokens=FINAL18_ROSTER.find(e=>e.payloadSha256===payloadSha256(currentText))!.tokens;const baseBody=mechanicalActionModelRequest(currentText);const sysBound=(b:typeof baseBody)=>promptTokenBound([...b.messages,{content:JSON.stringify(b.response_format)}]);expect(rosterTokens).toBe(sysBound(baseBody)+700);
  // Larger synthetic request through the existing protected request-builder seam; roster, hash and cap are untouched.
  const largerBody={...baseBody,messages:[baseBody.messages[0],{role:'user' as const,content:JSON.stringify({message:currentText+'א'.repeat(120)})}]};const largerRequired=sysBound(largerBody)+700;expect(sysBound(largerBody)).toBeLessThanOrEqual(5000);expect(rosterTokens).toBeLessThan(largerRequired);
  const obsoleteTokens=rosterTokens,currentRequired=largerRequired;
  process.env.ASSISTANT_FINAL18_QA_ENABLED='1';const denied=await request('/assistant/actions/'+conv+'/interpret',{text:currentText,currentSeasonId:1,requestId:randomUUID()});expect(denied.body.review).toBeUndefined();expect(calls).toBe(0);
  await ds.query('UPDATE assistant_final18_qa_allowance SET enabled=true WHERE id=$1',[id]);
  let denialCode:string|undefined;const original=RegisteredActionInterpreter.prototype.interpret;
  const observer=jest.spyOn(RegisteredActionInterpreter.prototype,'interpret').mockImplementation(async function(input){try{return await original.call(this,input);}catch(e){denialCode=(e as any).code;throw e;}});
  const seam=jest.spyOn(ManagedActionCandidateInterpreter.prototype as any,'modelRequest').mockImplementation(()=>largerBody);
  try{
   const out=await request('/assistant/actions/'+conv+'/interpret',{text:currentText,currentSeasonId:1,requestId:randomUUID()});
   expect(denialCode).toBe('prompt_limit');expect(calls).toBe(0);expect(out.body.review).toBeUndefined();
   expect(await ds.transaction(m=>assistantBusinessSnapshot(m,11))).toBe(before);
   expect(await ds.query('SELECT '+LEDGER_HISTORY_COLUMNS+' FROM assistant_token_ledger ORDER BY id')).toEqual(history);
   console.info(JSON.stringify({localOnly:true,obsoleteAllowance:obsoleteTokens,currentRequiredReservation:currentRequired,denialCode,providerCalls:calls,reviewPresent:!!out.body.review,ledgerUnchanged:true}));
  }finally{observer.mockRestore();seam.mockRestore();}

 });
 it.each([false,true])('finite local payment keeps negative-looking names quoted: %s',async(quoted)=>{
  process.env.ASSISTANT_ACTION_MODEL_ENABLED='0';await ds.query('INSERT INTO customer("userId",name) VALUES(11,$1)',['לא']);const text=(quoted?'"לא"':'לא')+' שילם 30 שקל במזומן';await scope(text);const before=await ds.transaction(m=>assistantBusinessSnapshot(m,11));const out=await request('/assistant/actions/'+conv+'/interpret',{text,currentSeasonId:1,requestId:randomUUID()});expect(calls).toBe(0);if(quoted)expect(out.body.review?.items[0]).toMatchObject({kind:'payment.customer',data:{party:'לא',amount:30,method:'cash'}});else expect(out.body.review).toBeUndefined();expect(await ds.transaction(m=>assistantBusinessSnapshot(m,11))).toBe(before);
 });
 it.each([
  ['2026-11-21T22:30:00Z','2026-11-22'],['2026-07-01T21:30:00Z','2026-07-02'],['2026-12-31T22:30:00Z','2027-01-01'],
 ])('local payment parser and independent guard share the business day at %s',async(instant,day)=>{
  localNow=Date.parse(instant);process.env.ASSISTANT_ACTION_MODEL_ENABLED='0';const text='"לקוח דמה" שילם 30 שקל במזומן';await scope(text);const before=await ds.transaction(m=>assistantBusinessSnapshot(m,11));const out=await request('/assistant/actions/'+conv+'/interpret',{text,currentSeasonId:1,requestId:randomUUID()});expect(calls).toBe(0);expect(out.body.review?.items[0]).toMatchObject({kind:'payment.customer',data:{paidAt:Date.parse(day+'T00:00:00Z'),amount:30,method:'cash'}});expect(await ds.transaction(m=>assistantBusinessSnapshot(m,11))).toBe(before);
 });

});
