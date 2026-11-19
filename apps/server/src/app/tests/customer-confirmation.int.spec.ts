import { CustomerDal } from '../Partners/Customer/Dal/Customer.dal';
import { AddCustomerConfirmation1763800000000 } from '../database/1763800000000-AddCustomerConfirmation';
import { CustomerConfirmationService } from '../Assistant/Service/CustomerConfirmation.service';
import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { randomUUID } from 'crypto';
import { spawn, ChildProcess } from 'child_process';
import { writeFileSync } from 'fs';
import { buildDataSourceOptions } from '../database/data-source';
import { hashPassword, signSession } from '../Auth/Helpers/Auth.helpers';
import { CustomerEntity } from '../entities/entities';
import { CustomerProposalFixture } from '../Assistant/Service/CustomerProposal.fixture';
import { runAsUser } from '../Shared/Tenant/Tenant.helpers';
const run = process.env['CUSTOMER_INTERPRETER_PG']==='1';
(run?describe:describe.skip)('customer confirmation, actual HTTP app, disposable PostgreSQL only',()=>{
 it('requires explicit proof, isolates tenants, commits once, recovers and rolls back',async()=>{
  const prior={...process.env}, schema=`custsave_${Date.now()}`, fixture=randomUUID(), url=process.env['DATABASE_URL'];
  if(!url||new URL(url).hostname!=='127.0.0.1')throw Error('loopback_only');
  const root=new DataSource({type:'postgres',url});await root.initialize();await root.query(`CREATE SCHEMA "${schema}"`);
  Object.assign(process.env,{DB_SCHEMA:schema,AUTH_SECRET:'local-customer-save-test-secret-only-123456',SITE_NAME:'seasonal-manager-dev',ASSISTANT_CUSTOMER_ENV:'seasonal-manager-dev',ASSISTANT_CUSTOMER_FIXTURE:fixture,ASSISTANT_CUSTOMER_ENABLED:'1',ASSISTANT_CUSTOMER_SINCE:String(Date.now()-1000),ASSISTANT_CUSTOMER_UNTIL:String(Date.now()+1100000),ASSISTANT_ENGINE_ENABLED:'0',ASSISTANT_PROPOSAL_ENABLED:'0',ASSISTANT_SAVE_ENABLED:'0',ASSISTANT_CUSTOMER_INTERPRET_ENABLED:'0',SEED_DEMO:'false',PORT:'3000'});
  delete process.env['ASSISTANT_CUSTOMER_SAVE_LOCAL'];
  const ds=new DataSource(buildDataSourceOptions());await ds.initialize();
  await ds.query('INSERT INTO app_user(id,email,"passwordHash",role,"mustChangePassword") VALUES(11,$1,$2,\'user\',false),(12,$3,$2,\'user\',false)', ['save-owner@example.invalid',hashPassword('local-only-test-password'),'save-foreign@example.invalid']);
  const c=await ds.getRepository(CustomerEntity).save({userId:11,name:'לקוח דמה קיים'});
  await ds.query('INSERT INTO assistant_customer_fixture(id,owner,environment,version,enabled,expected_email,binding) VALUES($1,11,\'seasonal-manager-dev\',1,true,$2,$3)',[fixture,'save-owner@example.invalid',JSON.stringify([{id:c.id,name:c.name,archived:false}])]);
  let app:INestApplication|undefined,vite:ChildProcess|undefined;
  const call=async(path:string,body?:unknown,owner=11,headers:Record<string,string>={})=>{
   const r=await fetch('http://127.0.0.1:3000/api/'+path,{method:body===undefined?'GET':'POST',headers:{'content-type':'application/json','x-proposal-request':'1',cookie:`sid=${signSession(owner)}`,...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
   return {status:r.status,body:await r.json().catch(()=>null)};
  };
  const draft=async(name:string)=>{const id=(await call('assistant/customer-proposals',{})).body.id;expect((await call(`assistant/customer-proposals/${id}/messages`,{content:`שם: ${name}`,expectedRevision:0,clientMessageId:randomUUID()})).status).toBe(201);return id;};
  const review=async(id:number,revision=1)=>(await call(`assistant/customer-save/${id}/review`,{revision}));
  const commit=(id:number,r:any)=>call(`assistant/customer-save/${id}/commit`,{confirmationId:r.confirmationId,fingerprint:r.fingerprint});
  try {
   const {AppModule}=await import('../app.module');const mod=await Test.createTestingModule({imports:[AppModule]}).compile();app=mod.createNestApplication();app.setGlobalPrefix('api');await app.listen(3000,'127.0.0.1');
   const id=await draft('לקוח דמה נשמר');
   expect((await review(id)).status).toBe(503);
   process.env['ASSISTANT_CUSTOMER_SAVE_LOCAL']='1';
   expect((await call(`assistant/customer-save/${id}/review`,{revision:1,ownerId:12})).status).toBe(400);
   expect((await call(`assistant/customer-save/${id}/review`,{revision:1},11,{'x-proposal-request':'0'})).status).toBe(403);
   expect((await call(`assistant/customer-save/${id}/review`,{revision:1},11,{origin:'https://foreign.example.invalid'})).status).toBe(403);
   expect((await call(`assistant/customer-save/${id}/review`,{revision:1},12)).status).toBe(404);
   expect((await review(id,0)).status).toBe(409);
   const r=(await review(id)).body;
   expect((await commit(id,{...r,fingerprint:'0'.repeat(64)})).status).toBe(409);
   process.env['ASSISTANT_CUSTOMER_INTERPRET_ENABLED']='1';expect((await commit(id,r)).status).toBe(503);process.env['ASSISTANT_CUSTOMER_INTERPRET_ENABLED']='0';
   const saved=await Promise.all([commit(id,r),commit(id,r)]);expect(saved.map(x=>x.status)).toEqual([201,201]);expect(saved[0].body).toEqual(saved[1].body);
   expect(await ds.getRepository(CustomerEntity).countBy({userId:11,name:'לקוח דמה נשמר'})).toBe(1);
   expect((await call(`assistant/customer-save/${id}`)).body.receipt).toEqual(saved[0].body);
   expect((await call(`assistant/customer-proposals/${id}/messages`,{content:'שם: לקוח דמה אחר',expectedRevision:1,clientMessageId:randomUUID()})).status).toBe(409);
   expect((await runAsUser(11,()=>new CustomerConfirmationService(ds,new CustomerProposalFixture(ds)).recover(id))).receipt).toEqual(saved[0].body);
   const qr=ds.createQueryRunner();await qr.connect();await expect(new AddCustomerConfirmation1763800000000().down(qr)).rejects.toThrow('preservation');await qr.release();
   // Saving cannot silently expand the external-model fixture.
   await expect(runAsUser(11,async()=>{const f=mod.get(CustomerProposalFixture);await f.assertExclusive(await f.find());})).rejects.toThrow('customer_fixture_not_exclusive');
   const stale=await draft('לקוח דמה גרסה'),sr=(await review(stale)).body;
   await call(`assistant/customer-proposals/${stale}/messages`,{content:'שם: לקוח דמה תוקן',expectedRevision:1,clientMessageId:randomUUID()});
   expect((await commit(stale,sr)).status).toBe(409);
   const expired=await draft('לקוח דמה פג'),er=(await review(expired)).body;
   await ds.query('UPDATE assistant_customer_confirmation SET expires=0 WHERE id=$1',[er.confirmationId]);expect((await commit(expired,er)).status).toBe(409);
   const duplicate=await draft('לקוח דמה כפול'),dr=(await review(duplicate)).body;
   await ds.getRepository(CustomerEntity).save({userId:11,name:'לקוח דמה כפול'});expect((await commit(duplicate,dr)).status).toBe(409);
   const foreign=await draft('לקוח דמה זר');await ds.getRepository(CustomerEntity).save({userId:12,name:'לקוח דמה זר'});
   const fr=(await review(foreign)).body;expect((await commit(foreign,fr)).status).toBe(201);
   const rollback=await draft('לקוח דמה שחזור'),rr=(await review(rollback)).body;
   await ds.query("CREATE FUNCTION fail_customer_receipt() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic_save_rollback'; END $$");
   await ds.query('CREATE TRIGGER fail_customer_receipt BEFORE INSERT ON assistant_customer_receipt FOR EACH STATEMENT EXECUTE FUNCTION fail_customer_receipt()');
   expect((await commit(rollback,rr)).status).toBe(409);expect(await ds.getRepository(CustomerEntity).countBy({userId:11,name:'לקוח דמה שחזור'})).toBe(0);
   await ds.query('DROP TRIGGER fail_customer_receipt ON assistant_customer_receipt');expect((await commit(rollback,rr)).status).toBe(201);
   const cancelled=await draft('לקוח דמה ביטול');await call(`assistant/customer-proposals/${cancelled}/messages`,{content:'בטל את ההצעה',expectedRevision:1,clientMessageId:randomUUID()});expect((await review(cancelled,2)).status).toBe(409);
   const chat=await draft('לקוח דמה צאט');await call(`assistant/customer-proposals/${chat}/messages`,{content:'שמור',expectedRevision:1,clientMessageId:randomUUID()});expect(await ds.getRepository(CustomerEntity).countBy({userId:11,name:'לקוח דמה צאט'})).toBe(0);
   const raceA=await draft('לקוח דמה מירוץ'),raceB=await draft('לקוח דמה מירוץ');const ra=(await review(raceA)).body,rb=(await review(raceB)).body;
   expect((await Promise.all([commit(raceA,ra),commit(raceB,rb)])).map(x=>x.status).sort()).toEqual([201,409]);
   const browserId=await draft('לקוח דמה בדפדפן');
   writeFileSync('/tmp/customer-save-browser-context.json',JSON.stringify({id:browserId,cookie:signSession(11)}));
   if(process.env['CUSTOMER_SAVE_BROWSER']==='1'){
    vite=spawn(process.execPath,['node_modules/vite/bin/vite.js','--config','apps/client/vite.config.mts','--host','127.0.0.1','--port','4290'],{stdio:'inherit',env:{...process.env,VITE_ASSISTANT_SHELL:'1'}});
    for(let n=0;n<100;n++){try{if((await fetch('http://127.0.0.1:4290/')).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
    const child=spawn('python',['apps/server/src/app/tests/browser/customer-save-browser.py'],{stdio:'inherit'});expect(await new Promise(resolve=>child.on('exit',resolve))).toBe(0);
    expect(await ds.getRepository(CustomerEntity).countBy({userId:11,name:'לקוח דמה בדפדפן'})).toBe(1);
   }
   const ordinaryRace=await draft('לקוח דמה טופס מירוץ'),ordinaryProof=(await review(ordinaryRace)).body;
   const ordinary=await Promise.all([commit(ordinaryRace,ordinaryProof),call('customers',{name:'לקוח דמה טופס מירוץ'})]);
   expect(ordinary.filter(x=>x.status===201)).toHaveLength(1);
   expect(await ds.getRepository(CustomerEntity).countBy({userId:11,name:'לקוח דמה טופס מירוץ'})).toBe(1);
   const renameTarget=await ds.getRepository(CustomerEntity).save({userId:11,name:'לקוח דמה לפני שינוי'}),renameRace=await draft('לקוח דמה שינוי מירוץ'),renameProof=(await review(renameRace)).body;
   const renamed=await Promise.all([commit(renameRace,renameProof),fetch(`http://127.0.0.1:3000/api/customers/${renameTarget.id}`,{method:'PATCH',headers:{'content-type':'application/json',cookie:`sid=${signSession(11)}`},body:JSON.stringify({name:'לקוח דמה שינוי מירוץ'})}).then(r=>({status:r.status}))]);
   expect(renamed.filter(x=>x.status>=200&&x.status<300)).toHaveLength(1);
   expect(await ds.getRepository(CustomerEntity).countBy({userId:11,name:'לקוח דמה שינוי מירוץ'})).toBe(1);
   // Saved evidence and business customer outlive deleting the conversation.
   const deletion=await fetch(`http://127.0.0.1:3000/api/assistant/conversations/${id}`,{method:'DELETE',headers:{cookie:`sid=${signSession(11)}`}});
   expect(deletion.status).toBe(204);
   expect((await call(`assistant/customer-proposals/${id}`)).status).toBe(404);
   expect((await call(`assistant/customer-save/${id}`)).body.receipt).toEqual(saved[0].body);
   expect((await commit(id,r)).body).toEqual(saved[0].body);
   expect((await call(`assistant/customer-save/${id}`,undefined,12)).status).toBe(404);
   expect(await ds.getRepository(CustomerEntity).countBy({id:saved[0].body.customerId})).toBe(1);
   // Separate owner, fixture and managed save capability. Local synthetic DB only.
   const managedFixture=randomUUID(),saveFixture=randomUUID(),base=await ds.getRepository(CustomerEntity).save({userId:12,name:'לקוח דמה בסיס שמירה'});
   await ds.query('INSERT INTO assistant_customer_fixture(id,owner,environment,version,enabled,expected_email,binding) VALUES($1,12,\'seasonal-manager-dev\',1,true,$2,$3)',[managedFixture,'save-foreign@example.invalid',JSON.stringify((await ds.getRepository(CustomerEntity).findBy({userId:12})).map(c=>({id:c.id,name:c.name,archived:!!c.archivedAt})))]);
   const since=Date.now()-1000,until=Date.now()+1000000;
   await ds.query('INSERT INTO assistant_customer_save_fixture(id,owner,proposal_fixture,environment,expected_email,enabled,since_ms,until_ms,max_saves) VALUES($1,12,$2,\'seasonal-manager-dev\',$3,true,$4,$5,1)',[saveFixture,managedFixture,'save-foreign@example.invalid',since,until]);
   Object.assign(process.env,{ASSISTANT_CUSTOMER_FIXTURE:managedFixture,ASSISTANT_CUSTOMER_SAVE_LOCAL:'0',ASSISTANT_CUSTOMER_SAVE_ENABLED:'1',ASSISTANT_CUSTOMER_SAVE_OWNER:'12',ASSISTANT_CUSTOMER_SAVE_FIXTURE:saveFixture,ASSISTANT_CUSTOMER_SAVE_SINCE:String(since),ASSISTANT_CUSTOMER_SAVE_UNTIL:String(until),ASSISTANT_CUSTOMER_SAVE_MAX_SAVES:'1'});
   const mdraft=async(name:string)=>{const d=(await call('assistant/customer-proposals',{},12)).body.id;expect((await call(`assistant/customer-proposals/${d}/messages`,{content:`שם: ${name}`,expectedRevision:0,clientMessageId:randomUUID()},12)).status).toBe(201);return d;};
   const mreview=(d:number)=>call(`assistant/customer-save/${d}/review`,{revision:1},12);
   const mcommit=(d:number,p:any)=>call(`assistant/customer-save/${d}/commit`,{confirmationId:p.confirmationId,fingerprint:p.fingerprint},12);
   const ma=await mdraft('לקוח דמה מכסה א'),mb=await mdraft('לקוח דמה מכסה ב');
   const ms=(await call(`assistant/customer-proposals/${ma}`,undefined,12)).body;
   expect(ms.preview.saveAvailable).toBe(true);expect(ms.preview.saved).toBe(false);expect(ms.save.mode).toBe('managed_dev_confirmation');
   if(process.env['CUSTOMER_SAVE_BROWSER']==='1'){
    writeFileSync('/tmp/customer-save-browser-context.json',JSON.stringify({id:ma,cookie:signSession(12),name:'לקוח דמה מכסה א',managed:true,reviewOnly:true}));
    const browser=spawn('python',['apps/server/src/app/tests/browser/customer-save-browser.py'],{stdio:'inherit'});expect(await new Promise(resolve=>browser.on('exit',resolve))).toBe(0);
   }
   const mra=(await mreview(ma)).body,mrb=(await mreview(mb)).body;
   // Drift, expired window, foreign owner and other assistant paths fail closed.
   process.env['ASSISTANT_CUSTOMER_SAVE_OWNER']='11';expect((await mcommit(ma,mra)).status).toBe(503);process.env['ASSISTANT_CUSTOMER_SAVE_OWNER']='12';
   process.env['ASSISTANT_CUSTOMER_SAVE_UNTIL']=String(Date.now()-1);expect((await mcommit(ma,mra)).status).toBe(503);process.env['ASSISTANT_CUSTOMER_SAVE_UNTIL']=String(until);
   for(const flag of ['ASSISTANT_ENGINE_ENABLED','ASSISTANT_PROPOSAL_ENABLED','ASSISTANT_SAVE_ENABLED','ASSISTANT_INTERPRET_ENABLED','ASSISTANT_CUSTOMER_INTERPRET_ENABLED']){
    const prev=process.env[flag];process.env[flag]='1';expect((await mcommit(ma,mra)).status).toBe(503);process.env[flag]=prev;
   }
   await ds.query('UPDATE assistant_customer_save_fixture SET expected_email=$1 WHERE id=$2',['wrong@example.invalid',saveFixture]);expect((await mcommit(ma,mra)).status).toBe(503);
   await ds.query('UPDATE assistant_customer_save_fixture SET expected_email=$1 WHERE id=$2',['save-foreign@example.invalid',saveFixture]);
   await ds.query('UPDATE customer SET name=$1 WHERE id=$2',['לקוח דמה בסיס שונה',base.id]);expect((await mcommit(ma,mra)).status).toBe(503);
   await ds.query('UPDATE customer SET name=$1 WHERE id=$2',[base.name,base.id]);
   const extra=await ds.getRepository(CustomerEntity).save({userId:12,name:'לקוח דמה לא מורשה'});expect((await mcommit(ma,mra)).status).toBe(503);
   await ds.getRepository(CustomerEntity).delete(extra.id); // disposable local synthetic setup only
   // Turn the managed gate off after insertion: the same transaction must roll back.
   const originalCreate=CustomerDal.createInTransaction,createSpy=jest.spyOn(CustomerDal,'createInTransaction');
   createSpy.mockImplementationOnce(async(m,input)=>{const value=await originalCreate(m,input);process.env['ASSISTANT_CUSTOMER_SAVE_ENABLED']='0';return value;});
   try{expect((await mcommit(ma,mra)).status).toBe(503);}finally{createSpy.mockRestore();process.env['ASSISTANT_CUSTOMER_SAVE_ENABLED']='1';}
   expect(await ds.getRepository(CustomerEntity).countBy({userId:12,name:'לקוח דמה מכסה א'})).toBe(0);
   const capped=await Promise.all([mcommit(ma,mra),mcommit(mb,mrb)]);expect(capped.map(x=>x.status).sort()).toEqual([201,503]);
   const winner=capped[0].status===201?ma:mb,wp=capped[0].status===201?mra:mrb,won=capped.find(x=>x.status===201)!.body;
   const done=(await call(`assistant/customer-proposals/${winner}`,undefined,12)).body;
   expect(done.preview.saved).toBe(true);expect(done.preview.saveAvailable).toBe(false);expect(done.save.receipt).toEqual(won);
   await fetch(`http://127.0.0.1:3000/api/assistant/conversations/${winner}`,{method:'DELETE',headers:{cookie:`sid=${signSession(12)}`}});
   expect((await mcommit(winner,wp)).body).toEqual(won);expect((await mreview(capped[0].status===201?mb:ma)).status).toBe(503);
   // New process against the same DB, with all gates off, still recovers receipt.
   await app.close();app=undefined;
   const restarted=spawn(process.execPath,['dist/apps/server/main.js'],{stdio:'inherit',env:{...process.env,PORT:'3001',ASSISTANT_CUSTOMER_ENABLED:'0',ASSISTANT_CUSTOMER_SAVE_ENABLED:'0'}});
   try{
    for(let n=0;n<100;n++){try{if((await fetch(`http://127.0.0.1:3001/api/assistant/customer-save/${winner}`,{headers:{cookie:`sid=${signSession(12)}`}})).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
    const recovered=await fetch(`http://127.0.0.1:3001/api/assistant/customer-save/${winner}`,{headers:{cookie:`sid=${signSession(12)}`}});
    expect(recovered.status).toBe(200);expect((await recovered.json()).receipt).toEqual(won);
   }finally{restarted.kill();await new Promise(resolve=>restarted.on('exit',resolve));}
   writeFileSync('/downloads/customer-save-hardening-evidence.json',JSON.stringify({chatDeletionPreservesCustomer:true,receiptSurvivesChatDeletion:true,receiptSurvivesNewProcess:true,capRace:[201,503],capNotResetByChatDeletion:true,midTransactionDisableRollback:true,fixtureAccountAndDataDriftRefused:true,reciprocalSaveModelExclusion:true,authoritativeSavedSnapshot:true,noExternalCalls:true},null,2));
   expect(await ds.query('SELECT * FROM assistant_token_ledger')).toHaveLength(0);
   writeFileSync('/downloads/customer-save-evidence.json',JSON.stringify({defaultOff:true,strictBody:true,csrf:true,foreign404:true,stale:true,duplicateAtCommit:true,parallelOnce:true,recovery:true,rollback:true,cancelled:true,chatCannotSave:true,fixtureGuardPreserved:true,providerCalls:0,customerCount:await ds.getRepository(CustomerEntity).count()},null,2));
  }finally{if(vite&&vite.exitCode===null){vite.kill();await new Promise(r=>vite!.on('exit',r));}await app?.close();await ds.destroy();await root.query(`DROP SCHEMA "${schema}" CASCADE`);await root.destroy();process.env=prior;}
 },180000);
});
