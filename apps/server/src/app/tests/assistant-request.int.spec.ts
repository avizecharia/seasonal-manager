import { AssistantLowStockDal } from '../Assistant/Dal/AssistantLowStock.dal';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Client } from 'pg';
import { DataSource } from 'typeorm';
import { randomUUID } from 'crypto';
import { buildDataSourceOptions } from '../database/data-source';
import { ALL_ENTITIES, ProductCategoryEntity, SeasonEntity, UserEntity } from '../entities/entities';
import { InventoryDal } from '../Inventory/Dal/Inventory.dal';
import { InventoryService } from '../Inventory/Service/Inventory.servise';
import { SummaryDal } from '../Summary/Dal/Summary.dal';
import { SummaryService } from '../Summary/Service/Summary.servise';
import { SeasonDal } from '../Season/Dal/Season.dal';
import { runAsUser } from '../Shared/Tenant/Tenant.helpers';
import { AssistantDal } from '../Assistant/Dal/Assistant.dal';
import { AssistantService } from '../Assistant/Service/Assistant.servise';
import { ASSISTANT_ENGINE } from '../Assistant/Helpers/Assistant.engine';
import { GroqAssistantEngine } from '../Assistant/Helpers/GroqAssistant.engine';
import { PostgresTokenLedger } from '../Assistant/Helpers/Assistant.ledger';
import { AssistantMessageEntity, AssistantTokenLedgerEntity } from '../Assistant/Assistant.entities';

const url = process.env['DATABASE_URL'];
const d = url ? describe : describe.skip;
d('request resolver: real persistence and tenant-owned reads in disposable PostgreSQL', () => {
 const schema=`resolver_${Date.now()}_${Math.floor(Math.random()*1e6)}`;
 let ds:DataSource;
 let service:AssistantService;
 let user:number;
 let foreignUser:number;
 let oldId:number;
 let currentId:number;
 let inventoryFails=false;
 const env:NodeJS.ProcessEnv={};
 const transport=jest.fn(async()=>{throw new Error('No provider permitted in this local integration test');});
 const calls:{inventory:number[];summary:number[]}={inventory:[],summary:[]};
 beforeAll(async()=>{
  const c=new Client({connectionString:url});await c.connect();await c.query(`CREATE SCHEMA "${schema}"`);await c.end();
  const mod=await Test.createTestingModule({
   imports:[TypeOrmModule.forRoot(buildDataSourceOptions({...process.env,DB_SCHEMA:schema})),TypeOrmModule.forFeature(ALL_ENTITIES)],
   providers:[AssistantService,AssistantDal,PostgresTokenLedger,InventoryService, AssistantLowStockDal,InventoryDal,SummaryService,SummaryDal,SeasonDal,
    {provide:ASSISTANT_ENGINE,useFactory:(ledger:PostgresTokenLedger,summary:SummaryService,inventory:InventoryService,seasons:SeasonDal)=>new GroqAssistantEngine(ledger,()=>env,transport,Date.now,
     (uid,sid)=>runAsUser(uid,async()=>{calls.summary.push(sid);try{return await summary.get(sid);}catch{return null;}}),
     (uid,sid)=>runAsUser(uid,async()=>{calls.inventory.push(sid);if(inventoryFails)throw new Error('fixture');try{await summary.get(sid);return await inventory.availability(sid);}catch{return null;}}),
     (uid,ids)=>runAsUser(uid,async()=>(await Promise.all(ids.map(id=>seasons.findById(id)))).filter((s):s is NonNullable<typeof s>=>s!==null))),
     inject:[PostgresTokenLedger,SummaryService,InventoryService,SeasonDal]},
   ],
  }).compile();
  ds=mod.get(DataSource);service=mod.get(AssistantService);
  const u=await ds.getRepository(UserEntity).save({email:'resolver-owner@example.test',passwordHash:'fixture-only'});user=u.id;
  const f=await ds.getRepository(UserEntity).save({email:'resolver-foreign@example.test',passwordHash:'fixture-only'});foreignUser=f.id;
  const category=await ds.getRepository(ProductCategoryEntity).save({userId:user,name:'ארכיון הזמנות'});
  for(const year of [2025,2026]){const s=await ds.getRepository(SeasonEntity).save({userId:user,categoryId:category.id,name:`ארכיון הזמנות ${year}`,year,startDate:1,endDate:2,active:true});if(year===2025)oldId=s.id;else currentId=s.id;}
  Object.assign(env,{AUTH_SECRET:'local-only-state-signing-fixture-12345',ASSISTANT_ENGINE_ENABLED:'1',GROQ_API_KEY:'fixture-only-never-sent',ASSISTANT_QA_USER_ID:String(user),ASSISTANT_QA_SINCE:String(Date.now()-1000),ASSISTANT_QA_UNTIL:String(Date.now()+19*60000),ASSISTANT_QA_SEASON_IDS:`${oldId},${currentId}`});
 },60000);
 afterAll(async()=>{await ds?.destroy();const c=new Client({connectionString:url});await c.connect();await c.query(`DROP SCHEMA "${schema}" CASCADE`);await c.end();});
 beforeEach(()=>{calls.inventory=[];calls.summary=[];inventoryFails=false;});
 const start=()=>runAsUser(user,()=>service.createConversation({}));
 const send=(cid:number,content:string,clientMessageId=randomUUID())=>runAsUser(user,()=>service.send(cid,{content,clientMessageId,currentSeasonId:currentId}));
 it('persists the original four raw turns, retrieves the right owned season and never returns internal state to the client',async()=>{
  const c=await start();
  for(const q of ['תן סיכום של ארכיון הזמנות 2025','מה המלאי בעונה האחרת?','ומה בעונה הקודמת?','תציג את המלאי שלה']){
   const result=await send(c.id,q);expect(result.assistant.content).not.toMatch(/request-state|season-app|operation:/);
  }
  expect(calls.summary).toEqual([oldId]);expect(calls.inventory).toEqual([currentId,oldId,oldId]);
  const stored=await ds.getRepository(AssistantMessageEntity).find({where:{conversationId:c.id},order:{id:'ASC'}});
  expect(stored).toHaveLength(8);expect(stored.filter(m=>m.role==='assistant').every(m=>m.providerContent?.startsWith('[request-state:'))).toBe(true);
  expect(stored.at(-1)?.content).toContain('ארכיון הזמנות 2025');expect(stored.at(-1)?.content).toContain('לא נמצאו מוצרים');
  expect(transport).not.toHaveBeenCalled();expect(await ds.getRepository(AssistantTokenLedgerEntity).count()).toBe(0);
 });
 it('failed inventory request persists its barrier across thanks, then immediate year clarification completes inventory, not old summary',async()=>{
  const c=await start();await send(c.id,'תן סיכום של 2025');inventoryFails=true;
  const failed=await send(c.id,'מה המלאי בעונה האחרת?');expect(failed.assistant.content).toContain('לא הצלחתי');inventoryFails=false;
  await send(c.id,'תודה');const ask=await send(c.id,'ומה בעונה הקודמת?');expect(ask.assistant.content).toContain('לאיזו עונה להציג מלאי');
  const done=await send(c.id,'2026');expect(done.assistant.content).toContain('מלאי');expect(done.assistant.content).not.toContain('סיכום העונה');
  expect(calls.summary).toEqual([oldId]);expect(calls.inventory).toEqual([currentId,currentId]);
 });
 it('negative requests persist no fake success; duplicate send is idempotent and foreign user cannot enter the conversation',async()=>{
  const c=await start();const key=randomUUID();const first=await send(c.id,'אל תציג מלאי של 2026',key);const second=await send(c.id,'אל תציג מלאי של 2026',key);expect(second).toEqual(first);
  expect(calls.inventory).toEqual([]);expect(calls.summary).toEqual([]);
  await expect(runAsUser(foreignUser,()=>service.send(c.id,{content:'תציג מלאי של 2026',clientMessageId:randomUUID(),currentSeasonId:currentId}))).rejects.toThrow();
  expect((await ds.getRepository(AssistantMessageEntity).find({where:{conversationId:c.id}}))).toHaveLength(2);
 });
});
