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
import { CUSTOMER_INTERPRETER } from '../Assistant/Helpers/Assistant.customer-interpreter';
import { ASSISTANT_ENGINE } from '../Assistant/Helpers/Assistant.engine';
import { CustomerProposalFixture } from '../Assistant/Service/CustomerProposal.fixture';
const run = process.env['CUSTOMER_FREE_MOCK_ACCEPTANCE'] === '1';
(run ? describe : describe.skip)('free-language customer drafts through actual AppModule and launcher with a MOCK interpreter, disposable local only', () => {
 it('integrates route/history/recovery/deletion without a provider or customer write', async () => {
  const prior={...process.env}, schema=`customerfree_${Date.now()}_${Math.floor(Math.random()*1e6)}`, fixture=randomUUID();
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
  const evidence:Record<string,unknown>={schema,fixture,transport:'local_mock_no_external_call',beforeCustomerHash:before};
  const calls:string[]=[];
  const mock={enabled:()=>true,interpret:async(i:{text:string})=>{
    calls.push(i.text);const t=i.text;
    const name=/בעצם השם הוא ([^\n,]+)/.exec(t)?.[1]??/בשם ([^,\n]+?)(?:,|$)/.exec(t)?.[1];
    const phone=/(050-\d{7})/.exec(t)?.[1];const email=/([\w.]+@example\.invalid)/.exec(t)?.[1];
    const fields:Record<string,string>={};if(name)fields['name']=name.trim();if(phone)fields['phone']=phone;if(email)fields['email']=email;
    return Object.keys(fields).length?{kind:'update',fields}:{kind:'clarify'};
  }};
  const call=async(path:string,body?:unknown,owner:number|null=11,method=body===undefined?'GET':'POST')=>{
    const r=await fetch('http://127.0.0.1:3000/api/'+path,{method,headers:{'content-type':'application/json',...(owner===null?{}:{cookie:`sid=${signSession(owner)}`})},body:body===undefined?undefined:JSON.stringify(body)});
    return {status:r.status,body:await r.json().catch(()=>null)};
  };
  try {
    const {AppModule}=await import('../app.module');
    const mod=await Test.createTestingModule({imports:[AppModule]}).overrideProvider(ASSISTANT_ENGINE).useValue({isEnabled:()=>true,reply:async()=>{throw Error('provider_forbidden');}}).overrideProvider(CUSTOMER_INTERPRETER).useValue(mock).compile();
    app=mod.createNestApplication();app.setGlobalPrefix('api');await app.listen(3000,'127.0.0.1');
    const st=(await call('assistant/customer-proposals/status')).body;
    expect(st).toMatchObject({enabled:true,mode:'free_language_dev_fake_no_save',transport:'local_mock'});evidence.status=st;
    vite=spawn(process.execPath,['node_modules/vite/bin/vite.js','--config','apps/client/vite.config.mts','--host','127.0.0.1','--port','4286'],{cwd:process.cwd(),stdio:'inherit',env:{...process.env,VITE_ASSISTANT_SHELL:'1'}});
    for(let n=0;n<100;n++){try{if((await fetch('http://127.0.0.1:4286/')).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
    const p=spawn('python',['apps/server/src/app/tests/browser/customer-free-mock-browser.py'],{cwd:process.cwd(),stdio:'inherit',env:{...process.env}});
    const code=await new Promise<number|null>((resolve,reject)=>{p.on('error',reject);p.on('exit',resolve)});expect(code).toBe(0);
    evidence.browser=JSON.parse(readFileSync('/downloads/customer-free-mock-browser.json','utf8'));
    expect(calls.length).toBeGreaterThanOrEqual(3);evidence.mockCalls=calls.length;
    expect(await hash()).toBe(before);evidence.customerTableUnchanged=true;
    expect(await ds.query('SELECT * FROM assistant_token_ledger')).toHaveLength(0);evidence.ledgerRows=0;evidence.externalProviderCalls=0;
  } finally {
    if(vite&&vite.exitCode===null){vite.kill('SIGTERM');await new Promise(resolve=>vite!.once('exit',resolve));}
    await app?.close();if(ds.isInitialized)await ds.destroy();
    await root.query(`DROP SCHEMA "${schema}" CASCADE`);await root.destroy();
    writeFileSync('/downloads/customer-free-mock-acceptance.json',JSON.stringify(evidence,null,2));process.env=prior;
  }
 },180000);
});
