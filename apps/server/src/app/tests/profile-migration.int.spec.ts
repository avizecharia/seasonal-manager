import { DataSource } from 'typeorm';
import { Client } from 'pg';
import { spawnSync } from 'child_process';
import { join } from 'path';
import { buildDataSourceOptions } from '../database/data-source';
import { buildSecurityDataSourceOptions } from '@seasonal-manager/security/app/database/data-source';
const url=process.env['DATABASE_URL'];
(url?describe:describe.skip)('profile additive migrations and offline cutover preservation',()=>{
 const suffix=`${Date.now()}_${Math.floor(Math.random()*1e6)}`,a=`pm_app_${suffix}`,b=`pm_sec_${suffix}`;
 let app:DataSource,sec:DataSource;
 beforeAll(async()=>{
  const c=new Client({connectionString:url});await c.connect();await c.query(`CREATE SCHEMA "${a}"`);await c.query(`CREATE SCHEMA "${b}"`);await c.end();
  app=new DataSource({...buildDataSourceOptions({...process.env,DB_SCHEMA:a}),migrationsRun:false});sec=new DataSource({...buildSecurityDataSourceOptions({...process.env,DB_SCHEMA:b}),migrationsRun:false});
  await app.initialize();await sec.initialize();
  for(const ds of [app,sec]){const removed=ds.migrations.splice(ds.migrations.findIndex(m=>m.name?.startsWith('AddProfileName')),1);await ds.runMigrations();ds.migrations.push(...removed);}
 },60000);
 afterAll(async()=>{await app?.destroy();await sec?.destroy();const c=new Client({connectionString:url});await c.connect();await c.query(`DROP SCHEMA IF EXISTS "${a}" CASCADE`);await c.query(`DROP SCHEMA IF EXISTS "${b}" CASCADE`);await c.end();});
 it('new name starts null without changing existing user columns; registered migration not repeated',async()=>{
  for(const ds of [app,sec]){await ds.query('INSERT INTO app_user(id,email,"passwordHash") VALUES(71,$1,$2)',['migration@test.local','unchanged-hash']);const before=(await ds.query('SELECT row_to_json(app_user) AS row FROM app_user WHERE id=71'))[0].row;await ds.runMigrations();const after=(await ds.query('SELECT row_to_json(app_user) AS row FROM app_user WHERE id=71'))[0].row;expect(after).toEqual({...before,name:null});expect(await ds.runMigrations()).toHaveLength(0);}
 });
 it('explicit forward and reverse preserve real names, no live databases involved',async()=>{
  await sec.query('DELETE FROM app_user');await app.query('UPDATE app_user SET name=$1 WHERE id=71',['שם מקומי']);
  const run=(flags:string[]=[])=>{const out=spawnSync(process.execPath,[join(__dirname,'..','..','..','..','..','tools','migrate-auth-to-security.mjs'),...flags],{cwd:process.cwd(),env:{...process.env,APP_DATABASE_URL:url,SECURITY_DATABASE_URL:url,APP_DB_SCHEMA:a,SECURITY_DB_SCHEMA:b},encoding:'utf8'});expect({status:out.status,error:out.stderr}).toEqual({status:0,error:''});};
  run();expect((await sec.query('SELECT name FROM app_user WHERE id=71'))[0].name).toBe('שם מקומי');await sec.query('UPDATE app_user SET name=$1 WHERE id=71',['שם מאובטח']);run(['--reverse']);expect((await app.query('SELECT name,"passwordHash" FROM app_user WHERE id=71'))[0]).toEqual({name:'שם מאובטח',passwordHash:'unchanged-hash'});
 });
});
