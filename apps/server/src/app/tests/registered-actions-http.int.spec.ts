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
const f=(path:string,value:any,evidence=String(value))=>({path,value,evidence});
const target=(kind:string,label:string)=>({kind,target:{label,evidence:label},fields:[]});
/** Real AppModule HTTP + registered scopes + strict decoder/core. Network only is mocked.
 * Each test owns a fresh disposable schema, including its OWN mock token ledger. */
const schema='registeredhttp_'+Date.now();
(url?describe:describe.skip).each([undefined,DEV_QWEN_ACTION_PROFILE])('registered action HTTP across business families profile %s',(profile)=>{let root:DataSource,ds:DataSource,app:any,base:string,conv:number,prior:NodeJS.ProcessEnv;
 let candidate:any,calls=0;let originalFetch:typeof fetch;let mockNow:number,clock:jest.SpyInstance;
 const request=async(path:string,body?:unknown)=>{const r=await originalFetch(base+path,{method:body===undefined?'GET':'POST',headers:{'content-type':'application/json','x-proposal-request':'1',cookie:'sid='+signSession(11)},...(body===undefined?{}:{body:JSON.stringify(body)})});return{status:r.status,body:await r.json()};};
 beforeEach(async()=>{
  prior={...process.env};originalFetch=global.fetch;calls=0;mockNow=Date.now();clock=jest.spyOn(Date,'now').mockImplementation(()=>mockNow);root=new DataSource({type:'postgres',url});await root.initialize();await root.query(`CREATE SCHEMA "${schema}"`);
  Object.assign(process.env,{DB_SCHEMA:schema,SITE_NAME:'seasonal-manager-dev',ASSISTANT_ACTIONS_ENABLED:'1',ASSISTANT_ACTION_MODEL_ENABLED:'1',GROQ_API_KEY:'mock-only-business-registration',AUTH_SECRET:'local-only-registered-business-key-123456',ASSISTANT_ENGINE_ENABLED:'0',SEED_DEMO:'false'});
  if(profile)process.env.ASSISTANT_ACTION_DEV_MODEL_PROFILE=profile;else delete process.env.ASSISTANT_ACTION_DEV_MODEL_PROFILE;
  global.fetch=async(input:any,init?:any)=>{if(String(input)!=='https://api.groq.com/openai/v1/chat/completions')return originalFetch(input,init);calls++;const body=JSON.parse(init.body);expect(body.messages).toHaveLength(2);expect(body.response_format).toEqual(MECHANICAL_FORMAT);expect(body).toEqual({...mechanicalActionModelRequest(JSON.parse(body.messages[1].content).message),model:profile?'qwen/qwen3.8-27b':'openai/gpt-oss-120b',reasoning_effort:'low',stream:false});return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify(mechanicalActionWireExample({outcome:'propose',candidates:[candidate]}))}}]}),{status:200});};
  const{AppModule}=await import('../app.module');const mod=await Test.createTestingModule({imports:[AppModule]}).compile();expect(mod.get(MANAGED_ACTION_INTERPRETER)).toBeInstanceOf(RegisteredActionInterpreter);app=mod.createNestApplication();app.setGlobalPrefix('api');await app.listen(0,'127.0.0.1');base=await app.getUrl()+'/api';ds=mod.get(DataSource);
  await ds.query('INSERT INTO app_user(id,email,"passwordHash",role,"mustChangePassword") VALUES(11,$1,$2,$3,false)',['registered@example.invalid','not-a-login','user']);await seedFixtures(ds,11);await ds.query('INSERT INTO customer("userId",name) VALUES(11,$1)',['לקוח דמה']);conv=(await request('/assistant/conversations',{})).body.id;
 });
 afterEach(async()=>{global.fetch=originalFetch;clock.mockRestore();await app?.close();await root.query(`DROP SCHEMA "${schema}" CASCADE`);await root.destroy();process.env=prior;});
 async function run(text:string,c:any,verify:(r:any)=>void){
  candidate=c;if(calls)mockNow+=61000;const now=Date.now(),snapshot=await ds.transaction(m=>assistantBusinessSnapshot(m,11));
  // New message registration updates only exact roster; history remains within THIS synthetic schema.
  await ds.query('INSERT INTO assistant_action_synthetic_scope(owner,enabled,free,since_ms,until_ms,max_commits,snapshot_hash,conversations,created_at,updated_at) VALUES(11,true,true,$1,$2,10,$3,$4,$1,$1) ON CONFLICT(owner) DO UPDATE SET snapshot_hash=EXCLUDED.snapshot_hash',[now-1000,now+1199000,snapshot,[conv]]);
  await ds.query('INSERT INTO assistant_action_model_scope(owner,conversation,enabled,free,zdr,since_ms,until_ms,payloads) VALUES(11,$1,true,true,true,$2,$3,$4) ON CONFLICT(owner,conversation) DO UPDATE SET payloads=EXCLUDED.payloads',[conv,now-1000,now+1199000,JSON.stringify([JSON.stringify({message:text})])]);
  // Only the mock clock advances. No ledger history is rewritten or pruned.
  const beforeCalls=calls;const out=await request('/assistant/actions/'+conv+'/interpret',{text,currentSeasonId:1,requestId:randomUUID()});expect(out.status).toBe(201);expect(out.body.transport).toBe('external_live');expect(calls).toBe(beforeCalls+1);if(!out.body.review)throw Error(JSON.stringify({kind:c.kind,body:out.body}));expect(out.body.review.items).toHaveLength(1);verify(out.body.review.items[0]);expect(await ds.transaction(m=>assistantBusinessSnapshot(m,11))).toBe(snapshot);
  const r=out.body.review;const committed=await request('/assistant/actions/review/'+r.confirmationId+'/confirm',{fingerprint:r.fingerprint});expect(committed.status).toBe(201);expect((await request('/assistant/actions/review/'+r.confirmationId+'/confirm',{fingerprint:r.fingerprint})).body).toEqual(committed.body);expect(calls).toBe(beforeCalls+1);return committed.body;
 }
 it('customer and supplier payments plus unique check redemption through review/explicit commit',async()=>{
  await run('רשום תשלום מ"לקוח דמה" של 50 שקלים בצק בתאריך 2026-11-21 לפירעון 2026-11-22',{kind:'payment.customer',fields:[f('customer','לקוח דמה'),f('amount',50,'50 שקלים'),f('method','check','בצק'),f('paidAt','2026-11-21'),f('dueDate','2026-11-22')]},r=>expect(r.data).toMatchObject({party:'לקוח דמה',amount:50,method:'check'}));
  await run('רשום תשלום לספק מטעי הגליל של 20 שקלים במזומן בתאריך 2026-11-21',{kind:'payment.supplier',fields:[f('supplier','מטעי הגליל'),f('amount',20,'20 שקלים'),f('method','cash','במזומן'),f('paidAt','2026-11-21')]},r=>expect(r.data).toMatchObject({party:'מטעי הגליל',amount:20,method:'cash'}));
  await run('סמן צק של לקוח דמה כנפרע',target('check.redeem','לקוח דמה'),r=>expect(r.kind).toBe('check.redeem'));expect((await ds.query('SELECT count(*)::int n FROM payment WHERE "redeemedAt" IS NOT NULL'))[0].n).toBe(1);
 });
 it('purchase exact carton cost, update and removal preserve explicit price basis',async()=>{
  await run('צור רכישה רגילה טיוטה מספק "מטעי הגליל" של לולב 2 קרטונים 10 יחידות בארגז במחיר 100 לארגז',{kind:'purchase.create',fields:[f('supplier','מטעי הגליל'),f('type','regular','רגילה'),f('status','draft','טיוטה'),f('lines.0.product','לולב'),f('lines.0.boxCount',2,'2 קרטונים'),f('lines.0.itemsPerBox',10,'10 יחידות בארגז'),f('lines.0.boxPrice',100,'100 לארגז')]},r=>expect(r.data.lines[0]).toMatchObject({boxCount:2,itemsPerBox:10,boxPrice:100}));
  expect(await ds.query('SELECT "userId","seasonId","supplierId",type,"consignmentPercent",status,"activatedAt","fulfilledAt",notes FROM purchase')).toEqual([{userId:11,seasonId:1,supplierId:2,type:'regular',consignmentPercent:null,status:'draft',activatedAt:null,fulfilledAt:null,notes:null}]);
  expect(await ds.query('SELECT "userId","productId","boxCount","itemsPerBox","unitCost","boxPrice","arrivedBoxCount",status,"arrivedAt" FROM purchase_line')).toEqual([{userId:11,productId:3,boxCount:2,itemsPerBox:10,unitCost:null,boxPrice:'100.00',arrivedBoxCount:0,status:'pending',arrivedAt:null}]);
  const refreshed=await request('/purchases?seasonId=1');expect(refreshed.status).toBe(200);expect(refreshed.body).toHaveLength(1);expect(refreshed.body[0]).toMatchObject({supplierId:2,supplierName:'מטעי הגליל',status:'draft',type:'regular',lines:[{productId:3,boxCount:2,itemsPerBox:10,boxPrice:100,unitCost:null,arrivedBoxCount:0,status:'pending'}]});
  expect((await ds.query('SELECT count(*)::int n FROM box WHERE "userId"=11'))[0].n).toBe(8);expect((await ds.query('SELECT count(*)::int n FROM payment WHERE "userId"=11'))[0].n).toBe(0);expect((await ds.query('SELECT count(*)::int n FROM sale WHERE "userId"=11'))[0].n).toBe(0);
  await run('עדכן רכישה של מטעי הגליל לפעילה',{...target('purchase.update','מטעי הגליל'),fields:[f('status','active','פעילה')]},r=>expect(r.kind).toBe('purchase.update'));
  await run('מחק רכישה של מטעי הגליל',target('purchase.remove','מטעי הגליל'),r=>expect(r.kind).toBe('purchase.remove'));expect((await ds.query('SELECT count(*)::int n FROM purchase'))[0].n).toBe(0);
 });
 const order=(status:string,label:string)=>({kind:'order.create',fields:[f('customer','לקוח דמה'),f('status',status,label),f('lines.0.product','לולב'),f('lines.0.cartons',1,'1 קרטון')]});
 it('order creates exact eligible box then updates and cancels atomically',async()=>{
  await run('צור הזמנה פעילה ללקוח דמה של לולב 1 קרטון',order('active','פעילה'),r=>expect(r.kind).toBe('order.create'));
  await run('עדכן הזמנה של לקוח דמה לטיוטה',{...target('order.update','לקוח דמה'),fields:[f('status','draft','טיוטה')]},r=>expect(r.kind).toBe('order.update'));
  await run('בטל הזמנה של לקוח דמה',target('order.cancel','לקוח דמה'),r=>expect(r.kind).toBe('order.cancel'));expect((await ds.query('SELECT count(*)::int n FROM sale'))[0].n).toBe(0);
 });
 it('order draft activates and pickup uses registered model label without model IDs',async()=>{
  await run('צור הזמנה טיוטה ללקוח דמה של לולב 1 קרטון',order('draft','טיוטה'),r=>expect(r.kind).toBe('order.create'));
  await run('הפעל הזמנה של לקוח דמה',target('order.activate','לקוח דמה'),r=>expect(r.kind).toBe('order.activate'));
  await run('הזמנה של לקוח דמה נאספה',target('order.pickup','לקוח דמה'),r=>expect(r.kind).toBe('order.pickup'));expect((await ds.query('SELECT count(*)::int n FROM sale WHERE "pickedUp"=true'))[0].n).toBe(1);
 });
 it('whole inventory closing review and confirmation use exact server-selected box set',async()=>{
  await run('סגור עונה כל המלאי',{kind:'season.close',fields:[]},r=>expect(r.kind).toBe('season.close'));expect((await ds.query('SELECT count(*)::int n FROM box WHERE "seasonId" NOT IN (1,2)'))[0].n).toBe(2);expect((await ds.query('SELECT count(*)::int n FROM box WHERE "seasonId"=1 AND "closedAs" IS NOT NULL'))[0].n).toBe(4);
 });
 it('simultaneous scoped reads and registered write, revocation/drift/cross-owner deny without any read provider call',async()=>{
  process.env.ASSISTANT_SCOPED_READ_ENABLED='1';expect((await request('/assistant/status')).body.enabled).toBe(false);
  const now=Date.now();await ds.query('INSERT INTO assistant_scoped_read_scope(owner,enabled,since_ms,until_ms,season_ids) VALUES(11,true,$1,$2,$3)',[now-1000,now+1199000,[1,2]]);
  await run('הוסף לקוח בשם "לקוח קריאה וכתיבה"',{kind:'customer.create',fields:[f('name','לקוח קריאה וכתיבה')]},r=>expect(r.kind).toBe('customer.create'));
  expect((await request('/assistant/status')).body.enabled).toBe(true);expect((await request('/assistant/actions/status')).body.enabled).toBe(true);const count=calls;const readConv=(await request('/assistant/conversations',{})).body.id;
  for(const text of ['תן סיכום','מה המלאי','מכירות לפי חודש','מי חייב לי כסף','מלאי נמוך']){const out=await request('/assistant/conversations/'+readConv+'/messages',{content:text,clientMessageId:randomUUID(),currentSeasonId:1});expect(out.status).toBe(201);expect(out.body.assistant.content).toContain('נתוני דמה בלבד');expect(out.body.assistant.content).not.toContain('לא הצלחתי');}
  expect(calls).toBe(count);expect((await ds.query('SELECT count(*)::int n FROM assistant_token_ledger'))[0].n).toBe(1);
  await ds.query('UPDATE assistant_scoped_read_scope SET enabled=false');expect((await request('/assistant/status')).body.enabled).toBe(false);expect((await request('/assistant/conversations/'+conv+'/messages',{content:'תן סיכום',clientMessageId:randomUUID(),currentSeasonId:1})).status).toBe(503);
  await ds.query('UPDATE assistant_scoped_read_scope SET enabled=true,season_ids=ARRAY[1,99999]');expect((await request('/assistant/status')).body.enabled).toBe(false);await ds.query('UPDATE assistant_scoped_read_scope SET season_ids=ARRAY[1,2]');
  await ds.query('INSERT INTO app_user(id,email,"passwordHash",role,"mustChangePassword") VALUES(12,$1,$2,$3,false)',['other@example.invalid','not-a-login','user']);const foreign=await originalFetch(base+'/assistant/status',{headers:{cookie:'sid='+signSession(12)}});expect((await foreign.json()).enabled).toBe(false);await ds.query('UPDATE customer SET notes=$1 WHERE "userId"=11',['unregistered drift']);expect((await request('/assistant/status')).body.enabled).toBe(false);
  expect(calls).toBe(count);
 });
 it.each([['on_spot','במקום'],['on_credit','בהקפה']])('immediate %s sale follows canonical inventory/debt and creates no automatic payment',async(mode,label)=>{
  await run('צור מכירה '+label+' ללקוח בשם "לקוח דמה" עבור מוצר בשם "לולב", 1 קרטון',{kind:'sale.create',fields:[f('customer','לקוח דמה'),f('mode',mode,label),f('lines.0.product','לולב'),f('lines.0.cartons',1,'1 קרטון')]},r=>{expect(r.data).toMatchObject({mode,customer:'לקוח דמה',paymentsUnchanged:true,total:2250,inventoryUnitsRemoved:50,customerBalanceIncrease:2250,newPayments:0});expect(r.data.lines[0]).toMatchObject({quantity:50,unitPrice:45});});
  expect((await ds.query('SELECT mode,status,quantity,"overridePrice","overrideBoxPrice","createdAt" FROM sale'))).toMatchObject([{mode,status:'active',quantity:50,overridePrice:null,overrideBoxPrice:null,createdAt:String(mockNow)}]);expect((await ds.query('SELECT count(*)::int n FROM payment'))[0].n).toBe(0);
  const sale=(await ds.query('SELECT id FROM sale'))[0];const forged=await request('/assistant/actions/'+conv+'/review',{requestId:randomUUID(),actions:[{kind:'order.cancel',targetId:sale.id}]});expect(forged.status).toBe(400);expect((await ds.query('SELECT count(*)::int n FROM sale'))[0].n).toBe(1);
 });
 it('immediate sale status is forbidden, preorder namespace cannot launder another sale mode',async()=>{
  const now=Date.now();await ds.query('INSERT INTO assistant_action_synthetic_scope(owner,enabled,free,since_ms,until_ms,max_commits,snapshot_hash,conversations,created_at,updated_at) VALUES(11,true,true,$1,$2,10,$3,$4,$1,$1)',[now-1000,now+1199000,await ds.transaction(m=>assistantBusinessSnapshot(m,11)),[conv]]);
  for(const action of [{kind:'sale.create',input:{seasonId:1,customerId:1,mode:'on_credit',status:'draft',lines:[{boxId:3}]}},{kind:'order.create',input:{seasonId:1,customerId:1,mode:'on_spot',lines:[{boxId:3}]}}])expect((await request('/assistant/actions/'+conv+'/review',{requestId:randomUUID(),actions:[action]})).status).toBe(400);
  expect((await ds.query('SELECT count(*)::int n FROM sale'))[0].n).toBe(0);
 });
 const safetyCases=[
  ['payment','רשום תשלום מ"לקוח דמה" של 50 שקלים במזומן בתאריך 2026-11-21',{kind:'payment.customer',fields:[f('customer','לקוח דמה'),f('amount',50,'50 שקלים'),f('method','cash','במזומן'),f('paidAt','2026-11-21')]}],
  ['purchase','צור רכישה רגילה טיוטה מספק "מטעי הגליל" של לולב 2 קרטונים 10 יחידות בארגז במחיר 100 לארגז',{kind:'purchase.create',fields:[f('supplier','מטעי הגליל'),f('type','regular','רגילה'),f('status','draft','טיוטה'),f('lines.0.product','לולב'),f('lines.0.boxCount',2,'2 קרטונים'),f('lines.0.itemsPerBox',10,'10 יחידות בארגז'),f('lines.0.boxPrice',100,'100 לארגז')]}],
  ['order','צור הזמנה טיוטה ללקוח דמה של לולב 1 קרטון',order('draft','טיוטה')],
  ['season','סגור עונה כל המלאי',{kind:'season.close',fields:[]}],
 ];
 for(const [family,text,c] of safetyCases)it.each(['cancel','drift','revoked','foreign'])('%s '+family+' review cannot produce business writes or another provider call',async(mode)=>{
  candidate=c;const now=Date.now(),snapshot=await ds.transaction(m=>assistantBusinessSnapshot(m,11));
  await ds.query('INSERT INTO assistant_action_synthetic_scope(owner,enabled,free,since_ms,until_ms,max_commits,snapshot_hash,conversations,created_at,updated_at) VALUES(11,true,true,$1,$2,10,$3,$4,$1,$1)',[now-1000,now+1199000,snapshot,[conv]]);
  await ds.query('INSERT INTO assistant_action_model_scope(owner,conversation,enabled,free,zdr,since_ms,until_ms,payloads) VALUES(11,$1,true,true,true,$2,$3,$4)',[conv,now-1000,now+1199000,JSON.stringify([JSON.stringify({message:text})])]);
  const out=await request('/assistant/actions/'+conv+'/interpret',{text,currentSeasonId:1,requestId:randomUUID()});expect(out.status).toBe(201);expect(out.body.review?.items).toHaveLength(1);expect(calls).toBe(1);const r=out.body.review;
  if(mode==='cancel')expect((await request('/assistant/actions/review/'+r.confirmationId+'/cancel',{})).status).toBe(201);
  if(mode==='drift')await ds.query('UPDATE customer SET notes=$1 WHERE "userId"=11',['concurrent local edit']);
  if(mode==='revoked')await ds.query('UPDATE assistant_action_synthetic_scope SET enabled=false WHERE owner=11');
  const expected=await ds.transaction(m=>assistantBusinessSnapshot(m,11));
  let foreignBefore:string|undefined;let result;if(mode==='foreign'){await ds.query('INSERT INTO app_user(id,email,"passwordHash",role,"mustChangePassword") VALUES(12,$1,$2,$3,false)',['foreign@example.invalid','not-a-login','user']);foreignBefore=await ds.transaction(m=>assistantBusinessSnapshot(m,12));const response=await originalFetch(base+'/assistant/actions/review/'+r.confirmationId+'/confirm',{method:'POST',headers:{'content-type':'application/json','x-proposal-request':'1',cookie:'sid='+signSession(12)},body:JSON.stringify({fingerprint:r.fingerprint})});result={status:response.status};}else result=await request('/assistant/actions/review/'+r.confirmationId+'/confirm',{fingerprint:r.fingerprint});
  if(foreignBefore!==undefined)expect(await ds.transaction(m=>assistantBusinessSnapshot(m,12))).toBe(foreignBefore);expect(result.status).toBeGreaterThanOrEqual(400);expect(await ds.transaction(m=>assistantBusinessSnapshot(m,11))).toBe(expected);expect(calls).toBe(1);expect((await ds.query('SELECT count(*)::int n FROM assistant_token_ledger'))[0].n).toBe(1);
 });

 it.each(['payment_party','check_target','season_label'])('ambiguous %s refuses without guessing or business writes',async(mode)=>{
  let text:string;
  if(mode==='payment_party'){await ds.query('INSERT INTO customer("userId",name) VALUES(11,$1)',['לקוח דמה']);text='רשום תשלום מ"לקוח דמה" של 50 שקלים במזומן בתאריך 2026-11-21';candidate={kind:'payment.customer',fields:[f('customer','לקוח דמה'),f('amount',50,'50 שקלים'),f('method','cash','במזומן'),f('paidAt','2026-11-21')]};}
  else if(mode==='check_target'){const customer=(await ds.query('SELECT id FROM customer WHERE name=$1',['לקוח דמה']))[0].id;await ds.query('INSERT INTO payment("userId","seasonId",direction,method,"customerId",amount,"paidAt","dueDate") VALUES(11,1,$1,$2,$3,50,$4,$5),(11,1,$1,$2,$3,80,$4,$5)',['from_customer','check',customer,Date.parse('2026-11-21'),Date.parse('2026-11-22')]);text='סמן צק של לקוח דמה כנפרע';candidate=target('check.redeem','לקוח דמה');}
  else {await ds.query('INSERT INTO season("userId","categoryId",year,name,"startDate","endDate",active) SELECT "userId","categoryId",year+1,name,"startDate","endDate",false FROM season WHERE id=1');text='סגור עונה ארבעת המינים 2026 כל המלאי';candidate={kind:'season.close',fields:[f('season','ארבעת המינים 2026')]};}
  const now=Date.now(),snapshot=await ds.transaction(m=>assistantBusinessSnapshot(m,11));await ds.query('INSERT INTO assistant_action_synthetic_scope(owner,enabled,free,since_ms,until_ms,max_commits,snapshot_hash,conversations,created_at,updated_at) VALUES(11,true,true,$1,$2,10,$3,$4,$1,$1)',[now-1000,now+1199000,snapshot,[conv]]);await ds.query('INSERT INTO assistant_action_model_scope(owner,conversation,enabled,free,zdr,since_ms,until_ms,payloads) VALUES(11,$1,true,true,true,$2,$3,$4)',[conv,now-1000,now+1199000,JSON.stringify([JSON.stringify({message:text})])]);
  const out=await request('/assistant/actions/'+conv+'/interpret',{text,currentSeasonId:1,requestId:randomUUID()});expect(out.status).toBe(201);expect(out.body.review).toBeUndefined();expect(calls).toBe(1);expect(await ds.transaction(m=>assistantBusinessSnapshot(m,11))).toBe(snapshot);
 });

});
