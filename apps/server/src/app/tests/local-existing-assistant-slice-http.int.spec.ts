import {strictModelFixture} from './strict-action-model.fixture';
import {COMPACT_STRICT_FORMAT,COMPACT_STRICT_SYSTEM} from '../Assistant/Actions/AssistantAction.strict-wire';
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
(url?describe:describe.skip)('local existing assistant vertical slice, no model/comparison',()=>{
 let mockScope:ManagedActionScope|null=null,mockCandidate:unknown=null,mockCalls=0,mockNow=Date.now();
 let root:DataSource,ds:DataSource,app:any,base:string,conv:number;let prior:NodeJS.ProcessEnv;const schema='actionhttp_'+Date.now();
 const call=async(path:string,body?:unknown,header?:Record<string,string>)=>{const r=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:header??{'content-type':'application/json','x-proposal-request':'1',cookie:'sid='+signSession(11)},...(body===undefined?{}:{body:JSON.stringify(body)})});return{status:r.status,body:await r.json()};};
 const interpret=(text:string)=>call('/assistant/actions/'+conv+'/interpret',{text,currentSeasonId:1,requestId:randomUUID()});
 const confirm=(r:any)=>call('/assistant/actions/review/'+r.confirmationId+'/confirm',{fingerprint:r.fingerprint});
 beforeAll(async()=>{prior={...process.env};root=new DataSource({type:'postgres',url});await root.initialize();await root.query(`CREATE SCHEMA "${schema}"`);Object.assign(process.env,{DB_SCHEMA:schema,SITE_NAME:'seasonal-manager-dev',ASSISTANT_ACTIONS_ENABLED:'1',AUTH_SECRET:'local-only-action-http-synthetic-key-123456',ASSISTANT_ENGINE_ENABLED:'0',SEED_DEMO:'false'});const{AppModule}=await import('../app.module');const mod=await Test.createTestingModule({imports:[AppModule]}).overrideProvider(MANAGED_ACTION_INTERPRETER).useFactory({inject:[PostgresTokenLedger],factory:(ledger:PostgresTokenLedger)=>new ManagedActionCandidateInterpreter(ledger,()=>mockScope,()=>"local_mock_only_not_a_provider_key",()=>process.env,async()=>{mockCalls++;return {ok:true,status:200,headers:{get:()=>null},text:async()=>JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify(strictModelFixture(mockCandidate))}}]})};},()=>mockNow)}).compile();app=mod.createNestApplication();app.setGlobalPrefix('api');await app.listen(0,'127.0.0.1');ds=mod.get(DataSource);await ds.query('INSERT INTO app_user(id,email,"passwordHash",role,"mustChangePassword") VALUES(11,$1,$2,$3,false)',['actions@example.invalid','not-a-login','user']);await seedFixtures(ds,11);base=(await app.getUrl())+'/api';});
 const registerScope=()=>ds.transaction(async m=>{const now=Date.now();const snapshot=await assistantBusinessSnapshot(m,11);await m.query('INSERT INTO assistant_action_synthetic_scope(owner,enabled,free,since_ms,until_ms,max_commits,commit_count,snapshot_hash,conversations,created_at,updated_at) VALUES(11,true,true,$1,$2,20,0,$3,$4,$1,$1) ON CONFLICT(owner) DO UPDATE SET enabled=true,free=true,since_ms=EXCLUDED.since_ms,until_ms=EXCLUDED.until_ms,max_commits=20,commit_count=0,snapshot_hash=EXCLUDED.snapshot_hash,conversations=EXCLUDED.conversations',[now-1000,now+600000,snapshot,[conv]]);});
 beforeEach(async()=>{conv=(await call('/assistant/conversations',{})).body.id;await registerScope();});
 afterAll(async()=>{await app?.close();await root.query(`DROP SCHEMA "${schema}" CASCADE`);await root.destroy();process.env=prior;});

 it('typed linked catalog request previews, saves atomically once, reads immediately and isolates other owner',async()=>{
 const text='הוסף ספק בשם שמעון דמה ; הוסף מוצר בשם הדס דמה מחיר 12 אצל שמעון דמה',requestId=randomUUID(),payload={text,currentSeasonId:1,requestId};
 const preview=await call('/assistant/actions/'+conv+'/interpret',payload);expect(preview.status).toBe(201);expect(preview.body.transport).toBe('none');expect(preview.body.review.items.map((i:any)=>i.kind)).toEqual(['supplier.create','product.create']);expect((await ds.query('SELECT count(*)::int AS n FROM supplier WHERE name=$1',['שמעון דמה']))[0].n).toBe(0);expect((await ds.query('SELECT count(*)::int AS n FROM product WHERE name=$1',['הדס דמה']))[0].n).toBe(0);
 const duplicate=await call('/assistant/actions/'+conv+'/interpret',payload);expect(duplicate.body.review.confirmationId).toBe(preview.body.review.confirmationId);
 await ds.query('INSERT INTO app_user(id,email,"passwordHash",role,"mustChangePassword") VALUES(12,$1,$2,$3,false)',['other-local@example.invalid','not-a-login','user']);
 const otherHeaders={'content-type':'application/json','x-proposal-request':'1',cookie:'sid='+signSession(12)};
 expect((await call('/assistant/actions/review/'+preview.body.review.confirmationId,undefined,otherHeaders)).status).toBe(503);expect((await call('/assistant/actions/review/'+preview.body.review.confirmationId+'/confirm',{fingerprint:preview.body.review.fingerprint},otherHeaders)).status).toBeGreaterThanOrEqual(400);
 const saved=await confirm(preview.body.review);expect(saved.status).toBe(201);expect((await confirm(preview.body.review)).body).toEqual(saved.body);const products=await call('/products?seasonId=1'),suppliers=await call('/suppliers');const product=products.body.find((p:any)=>p.name==='הדס דמה'),supplier=suppliers.body.find((p:any)=>p.name==='שמעון דמה');expect(product).toMatchObject({basePrice:12,supplierName:'שמעון דמה'});expect(product.supplierId).toBe(supplier.id);expect(products.body.filter((p:any)=>p.name==='הדס דמה')).toHaveLength(1);expect((await call('/products?seasonId=1',undefined,otherHeaders)).body).toEqual([]);expect((await call('/suppliers',undefined,otherHeaders)).body).toEqual([]);expect(mockCalls).toBe(0);
 });
 it('later invalid linked action leaves no partial supplier save',async()=>{const before=await ds.transaction(m=>assistantBusinessSnapshot(m,11));const bad=await call('/assistant/actions/'+conv+'/review',{requestId:randomUUID(),actions:[{kind:'supplier.create',ref:'sup',input:{name:'לא נשמר ספק'}},{kind:'product.create',input:{name:'לא נשמר מוצר',seasonId:999999,supplierId:{$ref:'sup'},basePrice:3}}]});expect(bad.status).toBe(400);expect(await ds.transaction(m=>assistantBusinessSnapshot(m,11))).toBe(before);expect((await ds.query('SELECT count(*)::int AS n FROM supplier WHERE name=$1',['לא נשמר ספק']))[0].n).toBe(0);expect(mockCalls).toBe(0);});
});
