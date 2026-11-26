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
const sharedPermissionSchema='finiteoracle_'+Date.now();
const f=(path:string,value:any,evidence=String(value))=>({path,value,evidence});
const target=(kind:string,label:string)=>({kind,target:{label,evidence:label},fields:[]});
/** Real AppModule HTTP + registered scopes + strict decoder/core. Network only is mocked.
 * Each test owns a fresh disposable schema, including its OWN mock token ledger. */
(url?describe:describe.skip).each([REAL_QWEN_ACTION_PROFILE])('finite offline oracle owner-bound route %s',(profile)=>{
 const schema=sharedPermissionSchema;let root:DataSource,ds:DataSource,app:any,base:string,conv:number,prior:NodeJS.ProcessEnv;
 let afterProvider:(()=>Promise<void>)|undefined;let candidate:any,calls=0;let originalFetch:typeof fetch;let mockNow:number,clock:jest.SpyInstance;
 const request=async(path:string,body?:unknown)=>{const r=await originalFetch(base+path,{method:body===undefined?'GET':'POST',headers:{'content-type':'application/json','x-proposal-request':'1',cookie:'sid='+signSession(17)},...(body===undefined?{}:{body:JSON.stringify(body)})});return{status:r.status,body:await r.json()};};
 beforeEach(async()=>{
  prior={...process.env};originalFetch=global.fetch;calls=0;afterProvider=undefined;mockNow=1795435200000;clock=jest.spyOn(Date,'now').mockImplementation(()=>mockNow);root=new DataSource({type:'postgres',url});await root.initialize();await root.query(`CREATE SCHEMA "${schema}"`);
  Object.assign(process.env,{DB_SCHEMA:schema,SITE_NAME:'seasonal-manager-dev',ASSISTANT_ACTIONS_ENABLED:'1',ASSISTANT_REAL_ACTIONS_ENABLED:'1',ASSISTANT_REAL_ACTION_OWNER:'17',ASSISTANT_REAL_ACTION_EMAIL:'registered@example.invalid',ASSISTANT_REAL_READ_ENABLED:'1',ASSISTANT_ACTION_MODEL_ENABLED:'1',GROQ_API_KEY:'mock-only-business-registration',AUTH_SECRET:'local-only-registered-business-key-123456',ASSISTANT_ENGINE_ENABLED:'0',SEED_DEMO:'false'});
  delete process.env.ASSISTANT_ACTION_DEV_MODEL_PROFILE;if(profile)process.env.ASSISTANT_REAL_ACTION_MODEL_PROFILE=profile;else delete process.env.ASSISTANT_REAL_ACTION_MODEL_PROFILE;
  global.fetch=async(input:any,init?:any)=>{if(String(input)!=='https://api.groq.com/openai/v1/chat/completions')return originalFetch(input,init);calls++;const body=JSON.parse(init.body);expect(body.model).toBe(profile?'qwen/qwen3.8-27b':'openai/gpt-oss-120b');expect(body.messages).toHaveLength(2);expect(Object.keys(JSON.parse(body.messages[1].content))).toEqual(['message']);expect(body.messages[1].content).not.toContain('PRIVATE_OLD_HISTORY');expect(body.response_format).toEqual(COMPACT_STRICT_FORMAT);await afterProvider?.();return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify(strictModelFixture({outcome:'propose',candidates:[candidate]}))}}]}),{status:200});};
  const{AppModule}=await import('../app.module');const mod=await Test.createTestingModule({imports:[AppModule]}).compile();expect(mod.get(MANAGED_ACTION_INTERPRETER)).toBeInstanceOf(RegisteredActionInterpreter);app=mod.createNestApplication();app.setGlobalPrefix('api');await app.listen(0,'127.0.0.1');base=await app.getUrl()+'/api';ds=mod.get(DataSource);
  await ds.query('INSERT INTO app_user(id,email,"passwordHash",role,"mustChangePassword") VALUES(17,$1,$2,$3,false)',['registered@example.invalid','not-a-login','user']);await seedFixtures(ds,17);await ds.query('INSERT INTO customer("userId",name) VALUES(17,$1)',['לקוח דמה']);conv=(await request('/assistant/conversations',{})).body.id;await ds.query('INSERT INTO assistant_real_action_permission(owner,account_email,site,enabled,free,zdr,submitted_text_only,explicit_review,accepted_at,approval_source,since_ms,until_ms) VALUES(17,$1,$2,true,true,true,true,true,$3,$4,$3,$5)',['registered@example.invalid','seasonal-manager-dev',mockNow-1000,'synthetic-test-approval-reference',mockNow+86400000]);
 });
 afterEach(async()=>{global.fetch=originalFetch;clock.mockRestore();await app?.close();await root.query(`DROP SCHEMA "${schema}" CASCADE`);await root.destroy();process.env=prior;});

 const collected:any[]=[];
 afterAll(()=>{require('fs').writeFileSync('/downloads/finite-oracle-capture-1422.json',JSON.stringify(collected,null,2));});
 it.each(require('./finite-oracle-cells.fixture.json'))('exact finite oracle cell $id',async(cell:any)=>{
  await ds.query('INSERT INTO app_user(id,email,"passwordHash",role,"mustChangePassword") VALUES(18,$1,$2,$3,false)',['other@example.invalid','not-a-login','user']);await seedFixtures(ds,18);await ds.query('INSERT INTO customer("userId",name) VALUES(18,$1)',['לקוח דמה']);
  let targets:any={};
  if(cell.id==='catalog-restore')targets.supplier=(await ds.query('INSERT INTO supplier("userId",name,"archivedAt") VALUES(17,$1,1) RETURNING id',['ספק דמה בארכיון']))[0].id;
  if(cell.id==='purchase-update'){targets.purchase=(await ds.query('INSERT INTO purchase("userId","seasonId","supplierId",type,status) VALUES(17,1,2,$1,$2) RETURNING id',['regular','draft']))[0].id;await ds.query('INSERT INTO purchase_line("userId","purchaseId","productId","boxCount","itemsPerBox","boxPrice") VALUES(17,$1,3,2,10,100)',[targets.purchase]);}
  if(cell.id==='preorder-pickup'){targets.sale=(await ds.query('INSERT INTO sale("userId","seasonId","customerId","boxId",mode,status,quantity,"createdAt") SELECT 17,1,(SELECT id FROM customer WHERE "userId"=17 AND name=$1),3,$2,$3,50,$4 RETURNING id',['לקוח דמה','pre_order','active',Date.UTC(2026,10,21)]))[0].id;}
  if(cell.id==='check-redeem')targets.payment=(await ds.query('INSERT INTO payment("userId","seasonId",direction,method,"customerId",amount,"paidAt","dueDate") SELECT 17,1,$1,$2,id,50,$3,$4 FROM customer WHERE "userId"=17 AND name=$5 RETURNING id',['from_customer','check',Date.UTC(2026,10,21),Date.UTC(2026,10,22),'לקוח דמה']))[0].id;
  if((cell.id==='ambiguous-reference'||cell.id==='product-selling-price-refusal'))await ds.query('INSERT INTO customer("userId",name) VALUES(17,$1),(17,$1)',['לקוח כפול']);
  targets.customers=await ds.query('SELECT id,"userId",name FROM customer ORDER BY id');targets.suppliers=await ds.query('SELECT id,"userId",name,"archivedAt" FROM supplier ORDER BY id');targets.boxes=await ds.query('SELECT id,"userId","seasonId","productId","itemCount" FROM box ORDER BY id');
  await ds.query('UPDATE purchase SET "createdAt"=$1 WHERE "userId"=17',[mockNow]);await ds.query("UPDATE sale SET \"transactionId\"='22222222-2222-4222-8222-222222222222' WHERE \"userId\"=17");
  candidate=cell.candidate;const before17=await ds.transaction(m=>assistantBusinessSnapshot(m,17)),before18=await ds.transaction(m=>assistantBusinessSnapshot(m,18));
  const out=await request('/assistant/actions/'+conv+'/interpret',{text:cell.text,currentSeasonId:1,requestId:randomUUID()});expect(out.status).toBe(201);expect(calls).toBe(1);expect(out.body.transport).toBe('external_live');if(!out.body.review&&cell.id!=='ambiguous-reference'&&cell.id!=='customer-check')console.log('ORACLE_REFUSAL',cell.id,out.body);
  if((cell.id==='ambiguous-reference'||cell.id==='product-selling-price-refusal'||cell.id==='customer-check')){expect(out.body.review).toBeUndefined();if(cell.id==='customer-check'){/* Fixture artifact: owned name 'לקוח דמה' literally starts with the role word, so the glued 'מלקוח דמה' is ambiguous by design; the quoted form is covered by finite-owner-oracle-explicit.int.spec.ts. */expect(out.body.reply).toContain('בדיקות השרת לא אפשרו לאמת התאמה יחידה');expect(out.body.reply).toContain('לא נשמר שינוי עסקי');expect(out.body.reply).toContain('במרכאות');expect(out.body.reply).toContain('מלקוח דנה כהן');}}else{expect(out.body.review?.items).toHaveLength(1);expect(out.body.review.items[0].kind).toBe(candidate.kind);}
  expect(await ds.transaction(m=>assistantBusinessSnapshot(m,17))).toBe(before17);expect(await ds.transaction(m=>assistantBusinessSnapshot(m,18))).toBe(before18);
  const crypto=require('crypto'),requestBody={...require('../Assistant/Actions/AssistantAction.mechanical-wire').mechanicalActionModelRequest(cell.text),model:'qwen/qwen3.8-27b',reasoning_effort:'low',stream:false};
  const record={id:cell.id,text:cell.text,clock:mockNow,owner:17,otherOwner:18,currentSeasonId:1,targets,before17,before18,expectedReview:out.body.review?.items??null,requestSha256:crypto.createHash('sha256').update(JSON.stringify(requestBody)).digest('hex'),seedRecipeSha256:crypto.createHash('sha256').update(require('fs').readFileSync(__filename)).digest('hex')};
  const frozen=process.env.ORACLE_CAPTURE==='1'?null:require('./finite-oracle-expected.fixture.json').find((x:any)=>x.id===cell.id);if(process.env.ORACLE_CAPTURE!=='1'){expect(frozen).toBeDefined();const contract=require('./finite-oracle-request-contract-A4.fixture.json').cells[cell.id];expect(contract).toBeDefined();const {requestSha256:_a,seedRecipeSha256:_c,...businessNow}=record,{requestSha256:_b,seedRecipeSha256:_d,...businessFrozen}=frozen;expect(businessNow).toEqual(businessFrozen);expect(record.requestSha256).toBe(contract.requestSha256);expect(record.seedRecipeSha256).toBe(contract.seedRecipeSha256);}collected.push(record);
 });
});
