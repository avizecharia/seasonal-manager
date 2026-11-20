// Disposable embedded Postgres for the purchase commit int spec (same pattern as run-local-recovery.mjs).
// Default: one throwaway database per invocation. `--reuse`: keep one database at a fixed dir
// and run the suite twice back to back, proving consecutive-run isolation on a reused database
// (the int spec generates its own conversation/draft ids per run and cleans up only its own rows).
import EmbeddedPostgres from 'embedded-postgres';
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, existsSync } from 'node:fs';
const reuse=process.argv.includes('--reuse');
const dir=reuse?'/tmp/seasonal-purchase-commit-pg-reuse':'/tmp/seasonal-purchase-commit-pg-'+process.pid;
const fresh=!existsSync(dir+'/PG_VERSION');
mkdirSync(dir,{recursive:true});
const pg=new EmbeddedPostgres({databaseDir:dir,user:'seasonal',password:'local_fake_fixture_only',port:55478,persistent:reuse,autoRehydrateSymlinks:true});
const spec=process.argv.find(a=>a.endsWith('.spec.ts'))??'apps/server/src/app/tests/purchase-commit.int.spec.ts';
const runJest=()=>new Promise((resolve,reject)=>{
 const child=spawn('npx',['jest','--config','apps/server/jest.config.cts','--runInBand',spec],{cwd:process.cwd(),stdio:'inherit',env:{...process.env,DATABASE_URL:'postgres://seasonal:local_fake_fixture_only@localhost:55478/seasonal_ai'}});
 child.on('exit',resolve);child.on('error',reject);
});
try {
 if(fresh){await pg.initialise();}
 await pg.start();
 if(fresh){await pg.createDatabase('seasonal_ai');}
 const first=await runJest();
 let second=0;
 if(reuse&&first===0){console.log('\n--- second run on the same database ---\n');second=await runJest()??1;}
 process.exitCode=(first??1)||second;
} finally {await pg.stop();if(!reuse)rmSync(dir,{recursive:true,force:true});}
