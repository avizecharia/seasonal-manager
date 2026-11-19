import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { randomUUID, createHash } from 'crypto';
import { spawn, ChildProcess } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
import { buildDataSourceOptions } from '../database/data-source';
import { AddCustomerProposal1763600003000 } from '../database/1763600003000-AddCustomerProposal';
import { hashPassword, signSession } from '../Auth/Helpers/Auth.helpers';
import { UserEntity, CustomerEntity } from '../entities/entities';
import { AssistantDal } from '../Assistant/Dal/Assistant.dal';
import { ASSISTANT_ENGINE } from '../Assistant/Helpers/Assistant.engine';
import { CustomerProposalFixture } from '../Assistant/Service/CustomerProposal.fixture';
const run = process.env['CUSTOMER_APP_ACCEPTANCE'] === '1';
(run ? describe : describe.skip)('customer proposals in actual AppModule and actual launcher, disposable local only', () => {
 it('integrates route/history/recovery/deletion without a provider or customer write', async () => {
  const prior={...process.env}, schema=`customerapp_${Date.now()}_${Math.floor(Math.random()*1e6)}`, fixture=randomUUID();
  const url=process.env['DATABASE_URL'];
  if(!url||new URL(url).hostname!=='127.0.0.1')throw Error('loopback_only');
  const root=new DataSource({type:'postgres',url,migrationsRun:false,synchronize:false});await root.initialize();
  await root.query(`CREATE SCHEMA "${schema}"`);
  Object.assign(process.env,{DB_SCHEMA:schema,AUTH_SECRET:'customer-app-local-fake-auth-secret-123456789',SITE_NAME:'seasonal-manager-dev',
    ASSISTANT_CUSTOMER_ENV:'seasonal-manager-dev',ASSISTANT_CUSTOMER_FIXTURE:fixture,ASSISTANT_CUSTOMER_ENABLED:'1',
    ASSISTANT_CUSTOMER_SINCE:String(Date.now()-1000),ASSISTANT_CUSTOMER_UNTIL:String(Date.now()+1100000),
    ASSISTANT_ENGINE_ENABLED:'0',ASSISTANT_PROPOSAL_ENABLED:'0',ASSISTANT_SAVE_ENABLED:'0',SEED_DEMO:'false',PORT:'3000'});
  const ds=new DataSource(buildDataSourceOptions());await ds.initialize();
  const migration = new AddCustomerProposal1763600003000();
  const applied = await ds.query('SELECT name FROM migrations WHERE name=$1', ['AddCustomerProposal1763600003000']);
  expect(applied).toHaveLength(1);
  await ds.query('INSERT INTO app_user(id,email,"passwordHash",role,"mustChangePassword") VALUES(11,$1,$2,$3,false),(12,$4,$2,$3,false)',
    ['customer-owner@example.invalid',hashPassword('local-only-fixture'),'user','customer-foreign@example.invalid']);
  const customers=await ds.getRepository(CustomerEntity).save([
    {userId:11,name:'לקוח דמה קיים',phone:'050-1111111',email:'private-fixture@example.invalid',notes:'synthetic hidden notes'},
    {userId:11,name:'לקוח דמה בארכיון',archivedAt:123},
    {userId:12,name:'לקוח דמה זר'},
  ]);
  const binding=customers.slice(0,2).map(c=>({id:c.id,name:c.name,archived:!!c.archivedAt}));
  await ds.query('INSERT INTO assistant_customer_fixture(id,owner,environment,version,enabled,expected_email,binding) VALUES($1,11,$2,1,true,$3,$4)',[fixture,'seasonal-manager-dev','customer-owner@example.invalid',JSON.stringify(binding)]);
  const hash=async()=>createHash('sha256').update(JSON.stringify(await ds.query('SELECT * FROM customer ORDER BY id'))).digest('hex');
  const before=await hash();
  await ds.query("CREATE FUNCTION reject_customer_business_write() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'customer_business_write_forbidden'; END $$");
  await ds.query('CREATE TRIGGER reject_customer_business_write BEFORE INSERT OR UPDATE OR DELETE ON customer FOR EACH STATEMENT EXECUTE FUNCTION reject_customer_business_write()');
  let app:INestApplication|undefined,vite:ChildProcess|undefined,server:ChildProcess|undefined;
  let engineCalls=0;const engine={isEnabled:()=>true,reply:async()=>{engineCalls++;throw Error('provider_forbidden');}};
  const evidence:Record<string,unknown>={schema,fixture,migrationRegistered:true,beforeCustomerHash:before};
  let apiPort=3000;
  const call=async(path:string,body?:unknown,owner:number|null=11,method=body===undefined?'GET':'POST')=>{
    const r=await fetch(`http://127.0.0.1:${apiPort}/api/`+path,{method,headers:{'content-type':'application/json',...(owner===null?{}:{cookie:`sid=${signSession(owner)}`})},...(body===undefined?{}:{body:JSON.stringify(body)})});
    return {status:r.status,body:await r.json().catch(()=>null)};
  };
  const turn=(id:number,content:string,revision:number,key=randomUUID())=>call(`assistant/customer-proposals/${id}/messages`,{content,expectedRevision:revision,clientMessageId:key});
  const runPython=async(phase:string)=>{
    const p=spawn('python',['apps/server/src/app/tests/browser/customer-app-browser.py',phase],{cwd:process.cwd(),stdio:'inherit',env:{...process.env}});
    const code=await new Promise<number|null>((resolve,reject)=>{p.on('error',reject);p.on('exit',resolve)});expect(code).toBe(0);
  };
  try {
    const {AppModule}=await import('../app.module');
    const mod=await Test.createTestingModule({imports:[AppModule]}).overrideProvider(ASSISTANT_ENGINE).useValue(engine).compile();
    app=mod.createNestApplication();app.setGlobalPrefix('api');await app.listen(3000,'127.0.0.1');
    const dal=mod.get(AssistantDal);const recent=jest.spyOn(dal,'recentMessages'),claim=jest.spyOn(dal,'claimTurn');
    expect((await call('assistant/customer-proposals',{},null)).status).toBe(401);
    expect((await call('assistant/customer-proposals',{},12)).status).toBe(404);
    expect((await call('assistant/customer-proposals',{owner:12})).status).toBe(400);
    expect((await call('assistant/customer-proposals/status')).body.enabled).toBe(true);
    const created=await call('assistant/customer-proposals',{});expect(created.status).toBe(201);const id=created.body.id;
    expect(created.body.kind).toBe('customer_proposal');
    expect((await call(`assistant/customer-proposals/${id}`,undefined,12)).status).toBe(404);
    expect((await call(`assistant/conversations/${id}/messages`)).status).toBe(404);
    expect((await call(`assistant/conversations/${id}/messages`,{content:'must not reach engine',clientMessageId:randomUUID()})).status).toBe(404);
    expect(engineCalls).toBe(0);expect(recent).not.toHaveBeenCalled();expect(claim).not.toHaveBeenCalled();
    for(const extra of [{ownerId:12},{state:{}},{catalog:[]},{interpretation:{kind:'save'}}])
      expect((await call(`assistant/customer-proposals/${id}/messages`,{content:'שם: לקוח דמה חדש',expectedRevision:0,clientMessageId:randomUUID(),...extra})).status).toBe(400);
    const key=randomUUID();const first=await turn(id,'שם: לקוח דמה חדש\nמייל: fake@example.invalid',0,key);expect(first.body.preview.revision).toBe(1);
    expect((await turn(id,'שם: לקוח דמה חדש\nמייל: fake@example.invalid',0,key))).toEqual(first);
    expect((await turn(id,'שם: לקוח דמה שונה',1,key)).status).toBe(409);
    expect((await turn(id,'שם: לקוח דמה שונה',0)).status).toBe(409);
    const parallel=await Promise.all([turn(id,'שם: לקוח דמה ראשון',1),turn(id,'שם: לקוח דמה שני',1)]);expect(parallel.map(r=>r.status).sort()).toEqual([201,409]);
    const snapshot=await call(`assistant/customer-proposals/${id}`);
    await ds.query("CREATE FUNCTION fail_customer_turn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic_turn_rollback'; END $$");
    await ds.query('CREATE TRIGGER fail_customer_turn BEFORE UPDATE ON assistant_customer_proposal FOR EACH ROW EXECUTE FUNCTION fail_customer_turn()');
    expect((await turn(id,'שם: לקוח דמה תקלה',2)).status).toBe(500);
    await ds.query('DROP TRIGGER fail_customer_turn ON assistant_customer_proposal');
    expect(await call(`assistant/customer-proposals/${id}`)).toEqual(snapshot);
    const fixtures=mod.get(CustomerProposalFixture);const lookup=jest.spyOn(fixtures,'find').mockRejectedValue(new Error('synthetic_lookup_unavailable'));
    try {expect((await turn(id,'שם: לקוח דמה קטלוג',2)).status).toBe(500);}finally{lookup.mockRestore();}
    expect(await call(`assistant/customer-proposals/${id}`)).toEqual(snapshot);
    await ds.query('UPDATE assistant_customer_fixture SET binding=$1 WHERE id=$2',[JSON.stringify([{...binding[0],name:'שם דמה שלא תואם'}]),fixture]);
    expect((await call(`assistant/customer-proposals/${id}`)).status).toBe(503);
    expect((await call('assistant/customer-proposals/status')).body.enabled).toBe(false);
    await ds.query('UPDATE assistant_customer_fixture SET binding=$1 WHERE id=$2',[JSON.stringify(binding),fixture]);
    const [stored]=await ds.query('SELECT state FROM assistant_customer_proposal WHERE "conversationId"=$1',[id]);
    await ds.query('UPDATE assistant_customer_proposal SET state=$1 WHERE "conversationId"=$2',[JSON.stringify({...stored.state,ownerId:12}),id]);
    expect((await call(`assistant/customer-proposals/${id}`)).status).toBe(409);
    await ds.query('UPDATE assistant_customer_proposal SET state=$1 WHERE "conversationId"=$2',[JSON.stringify(stored.state),id]);
    const beforeExpiry={since:process.env['ASSISTANT_CUSTOMER_SINCE'],until:process.env['ASSISTANT_CUSTOMER_UNTIL']};
    process.env['ASSISTANT_CUSTOMER_UNTIL']=String(Date.now()-1);
    expect((await turn(id,'שם: לקוח דמה כבוי',2)).status).toBe(503);
    expect((await call(`assistant/customer-proposals/${id}`)).status).toBe(200);
    Object.assign(process.env,{ASSISTANT_CUSTOMER_SINCE:beforeExpiry.since,ASSISTANT_CUSTOMER_UNTIL:beforeExpiry.until});
    const race=await Promise.all([turn(id,'שם: לקוח דמה במירוץ',2),call(`assistant/conversations/${id}`,undefined,11,'DELETE')]);
    expect(race[1].status).toBe(204);expect([201,404]).toContain(race[0].status);
    expect(await ds.query('SELECT * FROM assistant_customer_proposal WHERE "conversationId"=$1',[id])).toHaveLength(0);
    expect(await ds.query('SELECT * FROM assistant_customer_proposal_turn WHERE conversation=$1',[id])).toHaveLength(0);
    evidence.api={unauth401:true,foreign404:true,strictBody400:true,genericRoutes404:true,zeroDownstreamCalls:true,replay:true,parallel:[201,409],rollback:true,lookupFailsClosed:true,fixtureDriftRefused:true,persistedOwnerMismatch409:true,gateOffReadOnly:true,deleteRace:race.map(r=>r.status)};
    recent.mockRestore();claim.mockRestore();
    vite=spawn(process.execPath,['node_modules/vite/bin/vite.js','--config','apps/client/vite.config.mts','--host','127.0.0.1','--port','4286'],{cwd:process.cwd(),stdio:'inherit',env:{...process.env,VITE_ASSISTANT_SHELL:'1'}});
    for(let n=0;n<100;n++){try{if((await fetch('http://127.0.0.1:4286/')).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
    await runPython('before');
    const browser=JSON.parse(readFileSync('/downloads/customer-app-browser.json','utf8'));const browserId=browser.id;
    const persistedBefore=await call(`assistant/customer-proposals/${browserId}`);
    // Reverting must refuse while actual drafts exist; no implicit cleanup.
    const down=ds.createQueryRunner();await down.connect();await expect(migration.down(down)).rejects.toThrow('preservation');await down.release();
    await app.close();app=undefined;
    apiPort=3001;
    server=spawn(process.execPath,['dist/apps/server/main.js'],{cwd:process.cwd(),stdio:'inherit',env:{...process.env,PORT:'3001'}});
    for(let n=0;n<200;n++){try{if((await call('assistant/customer-proposals/status')).status===200)break;}catch{}await new Promise(r=>setTimeout(r,100));}
    expect(await call(`assistant/customer-proposals/${browserId}`)).toEqual(persistedBefore);
    await runPython('after');
    expect((await call(`assistant/customer-proposals/${browserId}`)).status).toBe(404);
    evidence.browser=JSON.parse(readFileSync('/downloads/customer-app-browser-after.json','utf8'));
    evidence.newServerProcessSameSnapshot=true;evidence.rollbackWithDraftsRefused=true;
    evidence.afterCustomerHash=await hash();expect(evidence.afterCustomerHash).toBe(before);
    expect(await ds.query('SELECT * FROM assistant_token_ledger')).toHaveLength(0);evidence.providerCalls=engineCalls;evidence.ledgerRows=0;
    expect(engineCalls).toBe(0);
    expect(await ds.query("SELECT * FROM assistant_conversation WHERE kind='customer_proposal'")).toHaveLength(0);
    const cleanDown=ds.createQueryRunner();await cleanDown.connect();await migration.down(cleanDown);
    expect((await ds.query("SELECT to_regclass('assistant_customer_proposal') AS table_name"))[0].table_name).toBeNull();
    await migration.up(cleanDown);await cleanDown.release();evidence.cleanDownAndReapply=true;
  } finally {
    for(const child of [server,vite])if(child && child.exitCode===null && child.signalCode===null){child.kill('SIGTERM');await new Promise(resolve=>child.once('exit',resolve));}
    await app?.close();if(ds.isInitialized)await ds.destroy();
    await root.query(`DROP SCHEMA "${schema}" CASCADE`);await root.destroy();
    writeFileSync('/downloads/customer-integrated-acceptance.json',JSON.stringify(evidence,null,2));process.env=prior;
  }
 },180000);
});
