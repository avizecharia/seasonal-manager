import EmbeddedPostgres from 'embedded-postgres';
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
const dir='/tmp/seasonal-intent-local-pg-'+process.pid;
mkdirSync(dir,{recursive:true});
const pg=new EmbeddedPostgres({databaseDir:dir,user:'seasonal',password:'local_fake_fixture_only',port:55477,persistent:false,autoRehydrateSymlinks:true});
try {
 await pg.initialise(); await pg.start(); await pg.createDatabase('seasonal_ai');
 const child=spawn('npx',['jest','--config','apps/server/jest.config.cts','--runInBand',...process.argv.slice(2)],{cwd:process.cwd(),stdio:'inherit',env:{...process.env,DATABASE_URL:'postgres://seasonal:local_fake_fixture_only@localhost:55477/seasonal_ai'}});
 const code=await new Promise((resolve,reject)=>{child.on('exit',resolve);child.on('error',reject)});
 process.exitCode=code??1;
} finally {await pg.stop();rmSync(dir,{recursive:true,force:true});}
