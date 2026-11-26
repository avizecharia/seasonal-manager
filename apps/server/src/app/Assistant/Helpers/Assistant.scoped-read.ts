import {DataSource,EntityManager} from 'typeorm';
import {AssistantAnswer,AssistantCallContext,AssistantEngine,AssistantHistoryItem,AssistantRefusal} from './Assistant.engine';
import {assistantBusinessSnapshot} from '../Actions/AssistantAction.core';
export const SCOPED_READ_DDL=`CREATE TABLE assistant_scoped_read_scope(
 owner integer PRIMARY KEY REFERENCES app_user(id) ON DELETE CASCADE,
 enabled boolean NOT NULL DEFAULT false,since_ms bigint NOT NULL,until_ms bigint NOT NULL,
 season_ids integer[] NOT NULL CHECK(cardinality(season_ids)=2 AND season_ids[1]<>season_ids[2]),
 CHECK(until_ms>since_ms AND until_ms-since_ms<=1200000))`;
/** No provider exists in the local engine supplied to this wrapper. A DB row alone
 * cannot enable reads, and an environment flag alone cannot register a fixture. */
export class RegisteredScopedReadEngine implements AssistantEngine{
 constructor(private readonly ds:DataSource,private readonly legacy:AssistantEngine,private readonly local:(env:NodeJS.ProcessEnv)=>AssistantEngine,private readonly env:()=>NodeJS.ProcessEnv=()=>process.env,private readonly now:()=>number=Date.now){}
 private requested(){return this.env().ASSISTANT_SCOPED_READ_ENABLED==='1';}
 isEnabled(ctx?:AssistantCallContext){if(!this.requested())return this.legacy.isEnabled(ctx);const e=this.env();return e.SITE_NAME==='seasonal-manager-dev'&&e.ASSISTANT_ENGINE_ENABLED!=='1'&&e.ASSISTANT_ACTIONS_ENABLED==='1'&&(e.AUTH_SECRET?.length??0)>=32&&ctx?.userId===11;}
 async available(ctx:AssistantCallContext){if(!this.requested())return this.legacy.isEnabled(ctx);try{return await this.ds.transaction(async m=>{await this.scope(m,ctx);return true;});}catch{return false;}}
 private deny():never{throw new AssistantRefusal('assistant_disabled','העוזר עדיין לא מחובר');}
 private async scope(m:EntityManager,ctx:AssistantCallContext){
  if(!this.requested()||!this.isEnabled(ctx))return this.deny();
  await m.query('SELECT pg_advisory_xact_lock(7311002,$1)',[ctx.userId]);await m.query('SELECT id FROM app_user WHERE id=$1 FOR UPDATE',[ctx.userId]);
  const snapshot=await assistantBusinessSnapshot(m,ctx.userId);
  const [write]=await m.query('SELECT * FROM assistant_action_synthetic_scope WHERE owner=$1 FOR UPDATE',[ctx.userId]);
  const [read]=await m.query('SELECT * FROM assistant_scoped_read_scope WHERE owner=$1 FOR UPDATE',[ctx.userId]);const now=this.now();
  if(!write||!write.enabled||!write.free||snapshot!==write.snapshot_hash||now<Number(write.since_ms)||now>=Number(write.until_ms)||!read||!read.enabled||now<Number(read.since_ms)||now>=Number(read.until_ms)||Number(read.until_ms)-Number(read.since_ms)>1200000||!Array.isArray(read.season_ids)||read.season_ids.length!==2||read.season_ids[0]===read.season_ids[1]||!read.season_ids.every((x:unknown)=>Number.isSafeInteger(x)&&Number(x)>0))return this.deny();
  const seasons=await m.query('SELECT id FROM season WHERE "userId"=$1 AND id=ANY($2::int[]) ORDER BY id',[ctx.userId,read.season_ids]);if(seasons.length!==2||ctx.currentSeasonId!==undefined&&!read.season_ids.includes(ctx.currentSeasonId))return this.deny();
  if(ctx.conversationId!==undefined){const [c]=await m.query('SELECT kind,"createdAt" FROM assistant_conversation WHERE "userId"=$1 AND id=$2',[ctx.userId,ctx.conversationId]);if(!c||c.kind!=='assistant'||Number(c.createdAt)<Number(read.since_ms)&&!write.conversations?.includes(ctx.conversationId))return this.deny();}
  return{snapshot,since:Number(read.since_ms),until:Number(read.until_ms),ids:read.season_ids as number[]};
 }
 async replyLocal(history:AssistantHistoryItem[],ctx:AssistantCallContext){if(!this.requested())return this.deny();return this.reply(history,ctx);}
 async reply(history:AssistantHistoryItem[],ctx?:AssistantCallContext):Promise<string|AssistantAnswer>{
  if(!this.requested())return this.legacy.reply(history,ctx);if(!ctx||ctx.conversationId===undefined)return this.deny();
  return this.ds.transaction(async m=>{const before=await this.scope(m,ctx),original=JSON.stringify(this.env());
   const config={...this.env(),ASSISTANT_ENGINE_ENABLED:'1',GROQ_API_KEY:'scoped-local-no-provider',ASSISTANT_QA_USER_ID:'11',ASSISTANT_QA_SINCE:String(before.since),ASSISTANT_QA_UNTIL:String(before.until),ASSISTANT_QA_SEASON_IDS:before.ids.join(',')};
   const out=await this.local(config).reply(history,ctx);const after=await this.scope(m,ctx);
   if(JSON.stringify(before)!==JSON.stringify(after)||original!==JSON.stringify(this.env()))return this.deny();return out;
  });
 }
}
