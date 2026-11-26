import {mechanicalActionWireExample as strictModelFixture} from '../Assistant/Actions/AssistantAction.mechanical-wire';
import {MECHANICAL_FORMAT as COMPACT_STRICT_FORMAT,MECHANICAL_SYSTEM as COMPACT_STRICT_SYSTEM} from '../Assistant/Actions/AssistantAction.mechanical-wire';
import {INTENT_DIRECTION_CASES} from './assistant-intent-direction.cases';
import {Test} from '@nestjs/testing';
import {DataSource} from 'typeorm';
import {randomUUID} from 'crypto';
import {signSession} from '../Auth/Helpers/Auth.helpers';
import {seedFixtures} from './fixtures';
import {assistantBusinessSnapshot} from '../Assistant/Actions/AssistantAction.core';
import {ACTION_DIRECT_SYSTEM} from '../Assistant/Actions/AssistantAction.candidate';
import {RegisteredActionInterpreter} from '../Assistant/Actions/AssistantAction.registration';
import {MANAGED_ACTION_INTERPRETER} from '../Assistant/Actions/AssistantAction.router';
const url=process.env.DATABASE_URL;
(url?describe:describe.skip)('managed mutation polarity, typed clearing and complete clause coverage, mocked only',()=>{
 jest.setTimeout(60000);let root:DataSource,ds:DataSource,app:any,base:string,conv:number,schema='final18_'+Date.now()+'_'+Math.floor(Math.random()*1e6),prior:NodeJS.ProcessEnv,originalFetch:typeof fetch,currentText:string,envelope:any,calls:number;
 const request=async(path:string,body:any)=>{const r=await originalFetch(base+path,{method:'POST',headers:{'content-type':'application/json','x-proposal-request':'1',cookie:'sid='+signSession(11)},body:JSON.stringify(body)});return {status:r.status,body:await r.json()};};
 beforeEach(async()=>{
  prior={...process.env};originalFetch=global.fetch;calls=0;root=new DataSource({type:'postgres',url});await root.initialize();await root.query(`CREATE SCHEMA "${schema}"`);
  Object.assign(process.env,{DB_SCHEMA:schema,SITE_NAME:'seasonal-manager-dev',ASSISTANT_ACTIONS_ENABLED:'1',ASSISTANT_ACTION_MODEL_ENABLED:'1',GROQ_API_KEY:'mock-only-never-network',AUTH_SECRET:'local-only-model-safety-key-123456',ASSISTANT_ENGINE_ENABLED:'0',SEED_DEMO:'false'});
  global.fetch=async(input:any,init?:any)=>{
   if(String(input)!=='https://api.groq.com/openai/v1/chat/completions')return originalFetch(input,init);
   calls++;expect(calls).toBe(1);const body=JSON.parse(init.body);expect(body.model).toBe('openai/gpt-oss-120b');expect(body.max_completion_tokens).toBe(700);expect(body.messages).toEqual([{role:'system',content:COMPACT_STRICT_SYSTEM},{role:'user',content:JSON.stringify({message:currentText})}]);
   return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify(strictModelFixture(envelope))}}],usage:{prompt_tokens:900,completion_tokens:300,total_tokens:1200}}),{status:200});
  };
  const {AppModule}=await import('../app.module');const mod=await Test.createTestingModule({imports:[AppModule]}).compile();expect(mod.get(MANAGED_ACTION_INTERPRETER)).toBeInstanceOf(RegisteredActionInterpreter);app=mod.createNestApplication();app.setGlobalPrefix('api');await app.listen(0,'127.0.0.1');base=await app.getUrl()+'/api';ds=mod.get(DataSource);await ds.query('INSERT INTO app_user(id,email,"passwordHash",role,"mustChangePassword") VALUES(11,$1,$2,$3,false)',['model-safety@example.invalid','not-a-login','user']);await seedFixtures(ds,11);await ds.query('INSERT INTO customer("userId",name) VALUES(11,$1)',['לקוח דמה']);conv=(await request('/assistant/conversations',{})).body.id;
 });
 afterEach(async()=>{global.fetch=originalFetch;await app?.close();await root.query(`DROP SCHEMA "${schema}" CASCADE`);await root.destroy();process.env=prior;});

 const matrix={cells:INTENT_DIRECTION_CASES};
 it.each(matrix.cells)('$id',async(cell:any)=>{
  currentText=cell.message;envelope=cell.envelope;
  for(const name of ['לקוח עדכון','לקוח מחיקה','לקוח שחזור','לקוח ביטול','לקוח הפעלה','לקוח איסוף','לקוח שיק'])await ds.query('INSERT INTO customer("userId",name,"archivedAt") VALUES(11,$1,$2)',[name,name==='לקוח שחזור'?1:null]);
  for(const name of ['ספק עדכון','ספק מחיקה','ספק שחזור'])await ds.query('INSERT INTO supplier("userId",name,"archivedAt") VALUES(11,$1,$2)',[name,name==='ספק שחזור'?1:null]);
  for(const name of ['מוצר עדכון','מוצר מחיקה','מוצר שחזור'])await ds.query('INSERT INTO product("userId","categoryId","supplierId",name,"basePrice","archivedAt") VALUES(11,1,2,$1,30,$2)',[name,name==='מוצר שחזור'?1:null]);
  if(cell.setup==='catalog_nonnull')await ds.query('UPDATE product SET "purchaseCost"=18,"alertThreshold"=4 WHERE name=$1',['מוצר עדכון']);
  const customer=async(name:string)=>(await ds.query('SELECT id FROM customer WHERE name=$1',[name]))[0].id;
  const order=async(name:string,box:number,status:string)=>ds.query('INSERT INTO sale("userId","seasonId","customerId","boxId",mode,status,quantity,"createdAt") SELECT 11,1,$1,id,$2,$3,"itemCount",$4 FROM box WHERE id=$5',[await customer(name),'pre_order',status,Date.UTC(2026,10,21),box]);
  if(cell.setup==='orders_update_cancel'){await order('לקוח דמה',3,'active');await order('לקוח ביטול',4,'active');}
  if(cell.setup==='orders_activate_pickup'){await order('לקוח הפעלה',3,'draft');await order('לקוח איסוף',4,'active');}
  const purchase=async(supplier:number,product:number)=>{const id=(await ds.query('INSERT INTO purchase("userId","seasonId","supplierId",type,status) VALUES(11,1,$1,$2,$3) RETURNING id',[supplier,'regular','draft']))[0].id;await ds.query('INSERT INTO purchase_line("userId","purchaseId","productId","boxCount","itemsPerBox","unitCost") VALUES(11,$1,$2,2,10,4)',[id,product]);};
  if(cell.setup?.startsWith('purchase_'))await purchase(2,3);
  if(cell.setup==='purchase_update_remove')await purchase(3,5);
  if(cell.setup==='redeem_check')await ds.query('INSERT INTO payment("userId","seasonId",direction,method,"customerId",amount,"paidAt","dueDate") VALUES(11,1,$1,$2,$3,30,$4,$5)',['from_customer','check',await customer('לקוח שיק'),Date.UTC(2026,10,21),Date.UTC(2026,10,22)]);
  const now=Date.now(),snapshot=await ds.transaction(m=>assistantBusinessSnapshot(m,11));
  await ds.query('INSERT INTO assistant_action_synthetic_scope(owner,enabled,free,since_ms,until_ms,max_commits,snapshot_hash,conversations,created_at,updated_at) VALUES(11,true,true,$1,$2,10,$3,$4,$1,$1)',[now-1000,now+1199000,snapshot,[conv]]);
  await ds.query('INSERT INTO assistant_action_model_scope(owner,conversation,enabled,free,zdr,since_ms,until_ms,payloads) VALUES(11,$1,true,true,true,$2,$3,$4)',[conv,now-1000,now+1199000,JSON.stringify([JSON.stringify({message:currentText})])]);
  const out=await request('/assistant/actions/'+conv+'/interpret',{text:currentText,currentSeasonId:1,requestId:randomUUID()});
  expect(out.status).toBe(201);expect(out.body.transport).toBe('external_live');expect(calls).toBe(1);
  if(cell.criterion==='exact_full_app_review'){expect(out.body.review?.items).toEqual(cell.expectedReviewItems);}else expect(out.body.review).toBeUndefined();
  expect(await ds.transaction(m=>assistantBusinessSnapshot(m,11))).toBe(snapshot);
 });
});
