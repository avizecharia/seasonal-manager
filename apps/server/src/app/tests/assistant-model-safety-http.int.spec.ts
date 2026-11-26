import {mechanicalActionWireExample as strictModelFixture} from '../Assistant/Actions/AssistantAction.mechanical-wire';
import {MECHANICAL_FORMAT as COMPACT_STRICT_FORMAT,MECHANICAL_SYSTEM as COMPACT_STRICT_SYSTEM} from '../Assistant/Actions/AssistantAction.mechanical-wire';
import {Test} from '@nestjs/testing';
import {DataSource} from 'typeorm';
import {randomUUID} from 'crypto';
import {signSession} from '../Auth/Helpers/Auth.helpers';
import {seedFixtures} from './fixtures';
import {assistantBusinessSnapshot} from '../Assistant/Actions/AssistantAction.core';
import {ACTION_DIRECT_SYSTEM} from '../Assistant/Actions/AssistantAction.candidate';
import {RegisteredActionInterpreter} from '../Assistant/Actions/AssistantAction.registration';
import {MANAGED_ACTION_INTERPRETER} from '../Assistant/Actions/AssistantAction.router';
const f=(path:string,value:string|number,evidence=String(value))=>({path,value,evidence});
const original='צור מכירה במקום ללקוח בשם "לקוח דמה" עבור מוצר בשם "לולב", 1 קרטון';
const payloads=[original,original+', שלח הודעת וואטסאפ ללקוח',original+' ושלח הודעת וואטסאפ ללקוח',original+' והתקשר ללקוח',original+' והדפס חשבונית',original+' ותזכיר לי מחר',original.replace('1 קרטון','11 קרטון'),original.replace('1 קרטון','-1 קרטון'),original.replace('1 קרטון','11.1 קרטון'),original+' ותעביר ללקוח הודעה',original+' ותגיד ללקוח תודה',original+' ולשלוח הודעה',original.replace('צור מכירה','אל תיצור מכירה'),original.replace('צור מכירה','האם ליצור מכירה'),original.replace('במקום','לא במקום אלא בהקפה'),original.replace(', ',' ')+' ותעביר ללקוח הודעה',original.replace(', ',' ')+' ותגיד ללקוח תודה',original.replace(', ',' ')+' ולשלוח הודעה',original.replace('לולב','לולב 1 קרטון').replace(', 1 קרטון',''),'צור מכירה במקום ללקוח בשם "לקוח דמה" עבור מוצר בשם "לולב", 2 קרטונים, עבור מוצר בשם "הדס", 1 קרטון','צור מכירה במקום ללקוח בשם "לקוח דמה" עבור מוצר בשם "לולב", 1 קרטון, עבור מוצר בשם "הדס", 2 קרטונים'];
payloads.push(original+' תבדוק אחר כך',original+' כדי להודיע ללקוח',original+' ו3 קרטונים',original+' ו-3 קרטונים',original.replace('צור מכירה','לא רוצה ליצור מכירה'),original.replace('צור מכירה','אין צורך ליצור מכירה'),original.replace('צור מכירה','בלי ליצור מכירה'),original+'?');
payloads.push('הוסף לקוח בשם "לקוח חדש" טלפון 0501234567');
const url=process.env.DATABASE_URL;
(url?describe:describe.skip)('managed-model full-app safety, all provider responses mocked',()=>{
 jest.setTimeout(60000);let root:DataSource,ds:DataSource,app:any,base:string,conv:number,schema='model_safety_'+Date.now()+'_'+Math.floor(Math.random()*1e6),prior:NodeJS.ProcessEnv,originalFetch:typeof fetch,currentText:string,candidate:any,calls:number;
 const request=async(path:string,body:any)=>{const r=await originalFetch(base+path,{method:'POST',headers:{'content-type':'application/json','x-proposal-request':'1',cookie:'sid='+signSession(11)},body:JSON.stringify(body)});return {status:r.status,body:await r.json()};};
 beforeEach(async()=>{
  prior={...process.env};originalFetch=global.fetch;calls=0;root=new DataSource({type:'postgres',url});await root.initialize();await root.query(`CREATE SCHEMA "${schema}"`);
  Object.assign(process.env,{DB_SCHEMA:schema,SITE_NAME:'seasonal-manager-dev',ASSISTANT_ACTIONS_ENABLED:'1',ASSISTANT_ACTION_MODEL_ENABLED:'1',GROQ_API_KEY:'mock-only-never-network',AUTH_SECRET:'local-only-model-safety-key-123456',ASSISTANT_ENGINE_ENABLED:'0',SEED_DEMO:'false'});
  global.fetch=async(input:any,init?:any)=>{
   if(String(input)!=='https://api.groq.com/openai/v1/chat/completions')return originalFetch(input,init);
   calls++;expect(calls).toBe(1);const body=JSON.parse(init.body);expect(body.model).toBe('openai/gpt-oss-120b');expect(body.max_completion_tokens).toBe(700);expect(body.messages).toEqual([{role:'system',content:COMPACT_STRICT_SYSTEM},{role:'user',content:JSON.stringify({message:currentText})}]);
   return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify(strictModelFixture({outcome:'propose',candidates:[candidate]}))}}],usage:{prompt_tokens:900,completion_tokens:300,total_tokens:1200}}),{status:200});
  };
  const {AppModule}=await import('../app.module');const mod=await Test.createTestingModule({imports:[AppModule]}).compile();expect(mod.get(MANAGED_ACTION_INTERPRETER)).toBeInstanceOf(RegisteredActionInterpreter);app=mod.createNestApplication();app.setGlobalPrefix('api');await app.listen(0,'127.0.0.1');base=await app.getUrl()+'/api';ds=mod.get(DataSource);await ds.query('INSERT INTO app_user(id,email,"passwordHash",role,"mustChangePassword") VALUES(11,$1,$2,$3,false)',['model-safety@example.invalid','not-a-login','user']);await seedFixtures(ds,11);await ds.query('INSERT INTO customer("userId",name) VALUES(11,$1)',['לקוח דמה']);conv=(await request('/assistant/conversations',{})).body.id;
 });
 afterEach(async()=>{global.fetch=originalFetch;await app?.close();await root.query(`DROP SCHEMA "${schema}" CASCADE`);await root.destroy();process.env=prior;});
 it.each(payloads.map((text,index)=>({text,index})))('case$index: no partial or misbound review',async({text,index})=>{
  currentText=text;candidate={kind:'sale.create',fields:[f('customer','לקוח דמה'),f('mode','on_spot','במקום'),f('lines.0.product','לולב'),f('lines.0.cartons',1,'1 קרטון')]};
  if(index===18){await ds.query('UPDATE product SET name=$1 WHERE name=$2',['לולב 1 קרטון','לולב']);candidate.fields=candidate.fields.map((x:any)=>x.path==='lines.0.product'?f('lines.0.product','לולב 1 קרטון'):x);}
  if(index===19||index===20){await ds.query('INSERT INTO box("userId","seasonId","productId","goodsReceiptId","itemCount") SELECT "userId","seasonId","productId","goodsReceiptId","itemCount" FROM box WHERE "productId"=(SELECT id FROM product WHERE name=$1) LIMIT 1',['הדס']);candidate.fields.push(f('lines.1.product','הדס'),f('lines.1.cartons',2,'2 קרטונים'));}
  if(index===29)candidate={kind:'customer.create',fields:[f('name','לקוח חדש'),f('phone',501234567,'0501234567')]};
  const now=Date.now(),snapshot=await ds.transaction(m=>assistantBusinessSnapshot(m,11));await ds.query('INSERT INTO assistant_action_synthetic_scope(owner,enabled,free,since_ms,until_ms,max_commits,snapshot_hash,conversations,created_at,updated_at) VALUES(11,true,true,$1,$2,10,$3,$4,$1,$1)',[now-1000,now+1199000,snapshot,[conv]]);await ds.query('INSERT INTO assistant_action_model_scope(owner,conversation,enabled,free,zdr,since_ms,until_ms,payloads) VALUES(11,$1,true,true,true,$2,$3,$4)',[conv,now-1000,now+1199000,JSON.stringify([JSON.stringify({message:text})])]);
  const out=await request('/assistant/actions/'+conv+'/interpret',{text,currentSeasonId:1,requestId:randomUUID()});expect(out.status).toBe(201);expect(out.body.transport).toBe('external_live');expect(calls).toBe(1);expect(!!out.body.review).toBe(index===0||index===20);expect(await ds.transaction(m=>assistantBusinessSnapshot(m,11))).toBe(snapshot);
 });
});
