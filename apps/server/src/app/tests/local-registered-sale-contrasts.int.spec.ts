import {mechanicalActionWireExample,MECHANICAL_FORMAT,mechanicalActionModelRequest} from '../Assistant/Actions/AssistantAction.mechanical-wire';
import {Test} from '@nestjs/testing';
import {DataSource} from 'typeorm';
import {randomUUID} from 'crypto';
import {signSession} from '../Auth/Helpers/Auth.helpers';
import {seedFixtures} from './fixtures';
import {assistantBusinessSnapshot} from '../Assistant/Actions/AssistantAction.core';
import {DEV_QWEN_ACTION_PROFILE,RegisteredActionInterpreter} from '../Assistant/Actions/AssistantAction.registration';
import {MANAGED_ACTION_INTERPRETER} from '../Assistant/Actions/AssistantAction.router';
jest.setTimeout(45000);
const url=process.env.DATABASE_URL;
const sharedSchema='registeredqwen_'+Date.now();
const f=(path:string,value:any,evidence=String(value))=>({path,value,evidence});
const target=(kind:string,label:string)=>({kind,target:{label,evidence:label},fields:[]});
/** Real AppModule HTTP + registered scopes + strict decoder/core. Network only is mocked.
 * Each test owns a fresh disposable schema, including its OWN mock token ledger. */
(url?describe:describe.skip).each([undefined,DEV_QWEN_ACTION_PROFILE])('registered action HTTP exact model profile %s',(profile)=>{
 const schema=sharedSchema;let root:DataSource,ds:DataSource,app:any,base:string,conv:number,prior:NodeJS.ProcessEnv;
 let candidate:any,calls=0;let originalFetch:typeof fetch;let mockNow:number,clock:jest.SpyInstance;
 const request=async(path:string,body?:unknown)=>{const r=await originalFetch(base+path,{method:body===undefined?'GET':'POST',headers:{'content-type':'application/json','x-proposal-request':'1',cookie:'sid='+signSession(11)},...(body===undefined?{}:{body:JSON.stringify(body)})});return{status:r.status,body:await r.json()};};
 beforeEach(async()=>{
  prior={...process.env};originalFetch=global.fetch;calls=0;mockNow=Date.now();clock=jest.spyOn(Date,'now').mockImplementation(()=>mockNow);root=new DataSource({type:'postgres',url});await root.initialize();await root.query(`CREATE SCHEMA "${schema}"`);
  Object.assign(process.env,{DB_SCHEMA:schema,SITE_NAME:'seasonal-manager-dev',ASSISTANT_ACTIONS_ENABLED:'1',ASSISTANT_ACTION_MODEL_ENABLED:'1',GROQ_API_KEY:'mock-only-business-registration',AUTH_SECRET:'local-only-registered-business-key-123456',ASSISTANT_ENGINE_ENABLED:'0',SEED_DEMO:'false'});
  if(profile)process.env.ASSISTANT_ACTION_DEV_MODEL_PROFILE=profile;else delete process.env.ASSISTANT_ACTION_DEV_MODEL_PROFILE;
  global.fetch=async(input:any,init?:any)=>{if(String(input)!=='https://api.groq.com/openai/v1/chat/completions')return originalFetch(input,init);calls++;const body=JSON.parse(init.body);expect(body.messages).toHaveLength(2);expect(body.response_format).toEqual(MECHANICAL_FORMAT);expect(body).toEqual({...mechanicalActionModelRequest(JSON.parse(body.messages[1].content).message),model:profile?'qwen/qwen3.8-27b':'openai/gpt-oss-120b',reasoning_effort:'low',stream:false});return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify(mechanicalActionWireExample(candidate))}}]}),{status:200});};
  const{AppModule}=await import('../app.module');const mod=await Test.createTestingModule({imports:[AppModule]}).compile();expect(mod.get(MANAGED_ACTION_INTERPRETER)).toBeInstanceOf(RegisteredActionInterpreter);app=mod.createNestApplication();app.setGlobalPrefix('api');await app.listen(0,'127.0.0.1');base=await app.getUrl()+'/api';ds=mod.get(DataSource);
  await ds.query('INSERT INTO app_user(id,email,"passwordHash",role,"mustChangePassword") VALUES(11,$1,$2,$3,false)',['registered@example.invalid','not-a-login','user']);await seedFixtures(ds,11);await ds.query('INSERT INTO customer("userId",name) VALUES(11,$1)',['לקוח דמה']);conv=(await request('/assistant/conversations',{})).body.id;
 });
 afterEach(async()=>{global.fetch=originalFetch;clock.mockRestore();await app?.close();await root.query(`DROP SCHEMA "${schema}" CASCADE`);await root.destroy();process.env=prior;});

 async function prepare(text:string,candidates:any[],denied=false){
  candidate={outcome:'propose',candidates};const now=Date.now(),snapshot=await ds.transaction(m=>assistantBusinessSnapshot(m,11));
  await ds.query('INSERT INTO assistant_action_synthetic_scope(owner,enabled,free,since_ms,until_ms,max_commits,snapshot_hash,conversations,created_at,updated_at) VALUES(11,true,true,$1,$2,10,$3,$4,$1,$1)',[now-1000,now+1199000,snapshot,[conv]]);
  await ds.query('INSERT INTO assistant_action_model_scope(owner,conversation,enabled,free,zdr,since_ms,until_ms,payloads) VALUES(11,$1,true,true,true,$2,$3,$4)',[conv,now-1000,now+1199000,JSON.stringify([JSON.stringify({message:text})])]);
  const out=await request('/assistant/actions/'+conv+'/interpret',{text,currentSeasonId:1,requestId:randomUUID()});expect(out.status).toBe(201);if(denied){expect(calls).toBe(0);expect(out.body.review).toBeUndefined();}else{expect(out.body.transport).toBe('external_live');expect(calls).toBe(1);}expect(await ds.transaction(m=>assistantBusinessSnapshot(m,11))).toBe(snapshot);return out.body;
 }
 const sale=(label:string)=>({kind:'sale.create',fields:[f('customer',label),f('mode','on_spot','במקום'),f('lines.0.product','לולב'),f('lines.0.cartons',1,'1 קרטון')]});
 it('registered full decoder/resolver/review existing customer sale; explicit confirm once changes exact inventory and debt only',async()=>{
  const out=await prepare('צור מכירה במקום ללקוח בשם "לקוח דמה" עבור מוצר בשם "לולב", 1 קרטון',[sale('לקוח דמה')]);
  expect(out.review.items.map((x:any)=>x.kind)).toEqual(['sale.create']);expect(out.review.items[0].data).toMatchObject({total:2250,inventoryUnitsRemoved:50,newPayments:0});
  expect((await ds.query('SELECT count(*)::int n FROM sale'))[0].n).toBe(0);
  const r=out.review,commit=await request('/assistant/actions/review/'+r.confirmationId+'/confirm',{fingerprint:r.fingerprint});expect(commit.status).toBe(201);expect((await request('/assistant/actions/review/'+r.confirmationId+'/confirm',{fingerprint:r.fingerprint})).body).toEqual(commit.body);
  expect(await ds.query('SELECT quantity,"boxId" FROM sale')).toEqual([{quantity:50,boxId:3}]);expect((await ds.query('SELECT count(*)::int n FROM payment'))[0].n).toBe(0);expect(calls).toBe(1);
  process.env.ASSISTANT_SCOPED_READ_ENABLED='1';await ds.query('INSERT INTO assistant_scoped_read_scope(owner,enabled,since_ms,until_ms,season_ids) VALUES(11,true,$1,$2,$3)',[mockNow-1000,mockNow+600000,[1,2]]);
  for(const text of ['תציג מלאי של ארבעת המינים 2026','תן סיכום של ארבעת המינים 2026']){const read=await request('/assistant/actions/'+conv+'/interpret',{text,currentSeasonId:1,requestId:randomUUID()});expect(read.status).toBe(201);expect(read.body.transport).toBe('local_read');if(text.startsWith('תן'))expect(read.body.reply).toContain('2,250');else expect(read.body.reply).not.toContain('לולב');}expect(calls).toBe(1);

 });
 it('registered full decoder and minimal evidence preserve explicit create+linked sale through atomic confirm, no partial saves',async()=>{
  const label='לקוח ניסוי חדש',out=await prepare('צור לקוח בשם "'+label+'" ; צור מכירה במקום ללקוח בשם "'+label+'" עבור מוצר בשם "לולב", 1 קרטון',[{kind:'customer.create',fields:[f('name',label)]},sale(label)]);
  expect(out.review?.items.map((x:any)=>x.kind)).toEqual(['customer.create','sale.create']);expect((await ds.query('SELECT count(*)::int n FROM customer WHERE name=$1',[label]))[0].n).toBe(0);expect((await ds.query('SELECT count(*)::int n FROM sale'))[0].n).toBe(0);
  const r=out.review,commit=await request('/assistant/actions/review/'+r.confirmationId+'/confirm',{fingerprint:r.fingerprint});expect(commit.status).toBe(201);expect((await request('/assistant/actions/review/'+r.confirmationId+'/confirm',{fingerprint:r.fingerprint})).body).toEqual(commit.body);
  const customers=await ds.query('SELECT id FROM customer WHERE name=$1',[label]);expect(customers).toHaveLength(1);expect(await ds.query('SELECT "customerId",quantity,"boxId" FROM sale')).toEqual([{customerId:customers[0].id,quantity:50,boxId:3}]);expect((await ds.query('SELECT count(*)::int n FROM payment'))[0].n).toBe(0);expect(calls).toBe(1);
 });
 it('cancel rejects linked group without partial new customer, sale or provider retry',async()=>{
  const label='לקוח ביטול חדש',text='צור לקוח בשם "'+label+'" ; צור מכירה במקום ללקוח בשם "'+label+'" עבור מוצר בשם "לולב", 1 קרטון';
  const out=await prepare(text,[{kind:'customer.create',fields:[f('name',label)]},sale(label)]);const r=out.review;
  expect((await request('/assistant/actions/review/'+r.confirmationId+'/cancel',{})).status).toBe(201);expect((await request('/assistant/actions/review/'+r.confirmationId+'/confirm',{fingerprint:r.fingerprint})).status).toBeGreaterThanOrEqual(400);
  expect((await ds.query('SELECT count(*)::int n FROM customer WHERE name=$1',[label]))[0].n).toBe(0);expect((await ds.query('SELECT count(*)::int n FROM sale'))[0].n).toBe(0);expect(calls).toBe(1);
 });
 it('business drift between linked review and confirmation refuses complete group',async()=>{
  const label='לקוח שינוי חדש',out=await prepare('צור לקוח בשם "'+label+'" ; צור מכירה במקום ללקוח בשם "'+label+'" עבור מוצר בשם "לולב", 1 קרטון',[{kind:'customer.create',fields:[f('name',label)]},sale(label)]);
  await ds.query('UPDATE customer SET notes=$1 WHERE name=$2',['synthetic local drift','לקוח דמה']);const r=out.review;expect((await request('/assistant/actions/review/'+r.confirmationId+'/confirm',{fingerprint:r.fingerprint})).status).toBeGreaterThanOrEqual(400);
  expect((await ds.query('SELECT count(*)::int n FROM customer WHERE name=$1',[label]))[0].n).toBe(0);expect((await ds.query('SELECT count(*)::int n FROM sale'))[0].n).toBe(0);expect(calls).toBe(1);
 });

 it.each(['unexpected-profile',''])('unexpected explicit profile %s refuses before model reservation',async(invalid)=>{
  process.env.ASSISTANT_ACTION_DEV_MODEL_PROFILE=invalid;
  await prepare('צור מכירה במקום ללקוח בשם "לקוח דמה" עבור מוצר בשם "לולב", 1 קרטון',[sale('לקוח דמה')],true);
  expect((await ds.query('SELECT count(*)::int n FROM assistant_token_ledger'))[0].n).toBe(0);
 });

});
