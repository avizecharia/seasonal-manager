import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Client } from 'pg';
import { DataSource } from 'typeorm';
import { buildDataSourceOptions } from '../database/data-source';
import { ALL_ENTITIES } from '../entities/entities';
import { AuthController } from '../Auth/Control/Auth.controll';
import { AuthDal } from '../Auth/Dal/Auth.dal';
import { AuthMiddleware } from '../Auth/Helpers/Auth.middleware';
import { resetAuthModeCache, signSession } from '../Auth/Helpers/Auth.helpers';
import { AuthService } from '../Auth/Service/Auth.servise';
import { buildSecurityDataSourceOptions } from '@seasonal-manager/security/app/database/data-source';
import { ALL_SECURITY_ENTITIES } from '@seasonal-manager/security/app/entities/entities';
import { SecurityAuthController } from '@seasonal-manager/security/app/auth.controller';
import { InternalController } from '@seasonal-manager/security/app/internal.controller';
import { SecurityService } from '@seasonal-manager/security/app/security.service';
import { hashPassword } from '@seasonal-manager/security/app/auth.helpers';
const url = process.env['DATABASE_URL'];
(url ? describe : describe.skip).each(['local', 'remote'])('personal profile %s', mode => {
  const suffix = `${Date.now()}_${Math.floor(Math.random()*1e6)}`;
  const appSchema = `profile_app_${suffix}`, secSchema = `profile_sec_${suffix}`;
  let app: INestApplication, security: INestApplication, ds: DataSource, sec: DataSource;
  let base: string, secBase: string, cookie: string, otherCookie: string;
  const prev = { SECURITY_API_URL: process.env['SECURITY_API_URL'], SECURITY_INTERNAL_KEY: process.env['SECURITY_INTERNAL_KEY'], INTERNAL_KEY: process.env['INTERNAL_KEY'] };
  const post = (path: string, body: unknown, sid = cookie, extra: Record<string,string> = {}) => fetch(base+path, { method:'POST', headers:{'content-type':'application/json','x-profile-request':'1', ...(sid ? {cookie:sid}:{}), ...extra}, body:JSON.stringify(body) });
  const users = () => mode === 'remote' ? sec : ds;
  beforeAll(async()=>{
    process.env['AUTH_SECRET']='test-secret-test-secret-test-secret-12';
    process.env['INTERNAL_KEY']='profile-test-internal-key';
    const c=new Client({connectionString:url});await c.connect();await c.query(`CREATE SCHEMA "${appSchema}"`);await c.query(`CREATE SCHEMA "${secSchema}"`);await c.end();
    const sm=await Test.createTestingModule({imports:[TypeOrmModule.forRoot(buildSecurityDataSourceOptions({...process.env, DB_SCHEMA:secSchema})),TypeOrmModule.forFeature(ALL_SECURITY_ENTITIES)],controllers:[SecurityAuthController,InternalController],providers:[SecurityService]}).compile();
    security=sm.createNestApplication();security.setGlobalPrefix('api');await security.listen(0);secBase=await security.getUrl();sec=sm.get(DataSource);
    const am=await Test.createTestingModule({imports:[TypeOrmModule.forRoot(buildDataSourceOptions({...process.env, DB_SCHEMA:appSchema})),TypeOrmModule.forFeature(ALL_ENTITIES)],controllers:[AuthController],providers:[AuthService,AuthDal]}).compile();
    ds=am.get(DataSource);app=am.createNestApplication();const guard=new AuthMiddleware(ds);app.use((req:never,res:never,next:never)=>guard.use(req,res,next));await app.listen(0);base=await app.getUrl();
    process.env['SECURITY_API_URL']=secBase;process.env['SECURITY_INTERNAL_KEY']='profile-test-internal-key';
    await ds.query(`INSERT INTO auth_control(key,value) VALUES('mode',$1) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value`,[mode]);resetAuthModeCache();
    for(const id of [31,32]) await users().query('INSERT INTO app_user(id,email,"passwordHash",role) VALUES($1,$2,$3,$4)',[id,`p${id}@test.local`,hashPassword('profile-pass-1'),id===31?'admin':'user']);
    const login=async(id:number)=>{const res=await post('/auth/login',{email:`p${id}@test.local`,password:'profile-pass-1'},'');expect(res.status).toBe(200);expect((await res.clone().json()).name).toBeNull();return res.headers.get('set-cookie')!.split(';')[0];};
    cookie=await login(31);otherCookie=await login(32);
  },60000);
  afterAll(async()=>{await app?.close();await security?.close();const c=new Client({connectionString:url});await c.connect();await c.query(`DROP SCHEMA IF EXISTS "${appSchema}" CASCADE`);await c.query(`DROP SCHEMA IF EXISTS "${secSchema}" CASCADE`);await c.end();for(const [k,v]of Object.entries(prev)){if(v===undefined)delete process.env[k];else process.env[k]=v;}resetAuthModeCache();});
  it('saves only current user, persists reload/login, sessions and credential columns unchanged',async()=>{
    const before=await users().query('SELECT id,email,"passwordHash",role,"mustChangePassword","failedAttempts","lockedUntil" FROM app_user ORDER BY id');
    const sessions=await sec.query('SELECT * FROM auth_session ORDER BY "tokenHash"');
    const saved=await post('/auth/profile',{name:'  אביאל זכריה  '});expect(saved.status).toBe(200);expect(await saved.json()).toMatchObject({id:31,name:'אביאל זכריה',email:'p31@test.local',role:'admin'});
    expect(await (await fetch(base+'/auth/me',{headers:{cookie}})).json()).toMatchObject({name:'אביאל זכריה'});
    expect(await (await fetch(base+'/auth/me',{headers:{cookie:otherCookie}})).json()).toMatchObject({name:null});
    expect(await users().query('SELECT id,email,"passwordHash",role,"mustChangePassword","failedAttempts","lockedUntil" FROM app_user ORDER BY id')).toEqual(before);
    expect(await sec.query('SELECT * FROM auth_session ORDER BY "tokenHash"')).toEqual(sessions);
    const login=await post('/auth/login',{email:'p31@test.local',password:'profile-pass-1'},'');expect((await login.json()).name).toBe('אביאל זכריה');
    expect((await post('/auth/profile',{name:'אביאל זכריה'})).status).toBe(200);
    if(mode==='remote')expect((await ds.query('SELECT name FROM app_user WHERE id=31'))[0].name).toBeNull();
  });
  it.each([{name:''},{name:'  '},{name:'a'.repeat(101)},{name:'a\nb'},{name:'\nA'},{name:'A\t'},{name:'a\u202eb'},{name:null},{name:3},{name:'A',role:'admin'},{name:'A',email:'x@y.z'},{name:'A',id:32},{other:'A'}])('rejects invalid or extra input %j',async body=>expect((await post('/auth/profile',body)).status).toBe(400));
  it('allows Unicode names and punctuation without HTML interpretation',async()=>{for(const name of ['محمد علي',"Anne-Marie O'Neil",'<b>Test</b>']){const res=await post('/auth/profile',{name});expect(res.status).toBe(200);expect((await res.json()).name).toBe(name);}});
  it('denies missing session, forged session, missing header, form content and foreign origin',async()=>{
    expect((await post('/auth/profile',{name:'N'},'')).status).toBe(401);
    expect((await post('/auth/profile',{name:'N'},'sid=forged')).status).toBe(401);
    for(const extra of [{'x-profile-request':''},{'content-type':'text/plain'},{origin:'https://evil.invalid'},{origin:'https://seasonal-manager-dev.netlify.app','x-forwarded-host':'seasonal-manager-dev.netlify.app','x-forwarded-proto':'https'}])expect((await post('/auth/profile',{name:'N'},cookie,extra)).status).toBe(403);
  });
  it('blocks forced-password and freeze, restores normal behavior after control reset',async()=>{
    await users().query('UPDATE app_user SET "mustChangePassword"=true WHERE id=31');expect((await post('/auth/profile',{name:'N'})).status).toBe(403);await users().query('UPDATE app_user SET "mustChangePassword"=false WHERE id=31');
    await users().query("INSERT INTO auth_control(key,value) VALUES('freeze','true') ON CONFLICT(key) DO UPDATE SET value='true'");expect((await post('/auth/profile',{name:'N'})).status).toBe(503);await users().query("UPDATE auth_control SET value='false' WHERE key='freeze'");
    expect((await post('/auth/profile',{name:'Final Name'})).status).toBe(200);
  });
  it('remote failure never writes local profile; revoked remote token cannot update directly',async()=>{
    if(mode!=='remote')return;
    const token=otherCookie.slice(4);expect((await fetch(secBase+'/api/auth/logout',{method:'POST',headers:{'content-type':'application/json','x-session-token':token,'x-internal-key':'profile-test-internal-key'},body:'{}'})).status).toBe(204);
    expect((await fetch(secBase+'/api/auth/profile',{method:'POST',headers:{'content-type':'application/json','x-session-token':token,'x-internal-key':'profile-test-internal-key'},body:JSON.stringify({name:'Forbidden'})})).status).toBe(401);
    process.env['SECURITY_API_URL']='http://127.0.0.1:1';try{expect((await post('/auth/profile',{name:'Do not fallback'})).status).toBe(503);expect((await ds.query('SELECT name FROM app_user WHERE id=31'))[0].name).toBeNull();}finally{process.env['SECURITY_API_URL']=secBase;}
  });
});
