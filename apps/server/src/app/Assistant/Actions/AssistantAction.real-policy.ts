import {ServiceUnavailableException} from '@nestjs/common';
import type {EntityManager} from 'typeorm';
import {SyntheticActionScopePolicy,AssistantActionScopePolicy} from './AssistantActionScope.policy';
/** A distinct owner-bound grant, never a renewal of a synthetic campaign.
 * Provisioning is server-side only, after identity and original approval checks.
 * No migration inserts grants or turns flags on. */
export const REAL_ACTION_PERMISSION_DDL=`CREATE TABLE assistant_real_action_permission(
 owner integer PRIMARY KEY REFERENCES app_user(id) ON DELETE CASCADE,
 account_email text NOT NULL,site text NOT NULL CHECK(site='seasonal-manager-dev'),
 enabled boolean NOT NULL DEFAULT false,free boolean NOT NULL DEFAULT false,zdr boolean NOT NULL DEFAULT false,
 submitted_text_only boolean NOT NULL DEFAULT false,explicit_review boolean NOT NULL DEFAULT false,
 accepted_at bigint NOT NULL CHECK(accepted_at>0),approval_source text NOT NULL CHECK(length(approval_source)>0),
 since_ms bigint NOT NULL,until_ms bigint,CHECK((until_ms IS NULL OR until_ms>since_ms) AND since_ms>=accepted_at))`;
export const realActionOwner=(env:NodeJS.ProcessEnv=process.env):number|null=>{
 const n=Number(env.ASSISTANT_REAL_ACTION_OWNER);
 return env.SITE_NAME==='seasonal-manager-dev'&&env.ASSISTANT_ACTIONS_ENABLED==='1'&&env.ASSISTANT_REAL_ACTIONS_ENABLED==='1'&&Number.isSafeInteger(n)&&n>0&&n!==11&&!!env.ASSISTANT_REAL_ACTION_EMAIL?.trim()?n:null;
};
export class RealActionScopePolicy implements AssistantActionScopePolicy{
 constructor(private readonly env:()=>NodeJS.ProcessEnv=()=>process.env,private readonly now:()=>number=Date.now){}
 async grant(m:EntityManager,owner:number,conversation?:number){
  if(!m.queryRunner?.isTransactionActive||realActionOwner(this.env())!==owner)throw new ServiceUnavailableException('פעולות אינן מורשות בחשבון הזה');
  const [r]=await m.query(`SELECT p.*,u.email AS actual_email FROM assistant_real_action_permission p JOIN app_user u ON u.id=p.owner WHERE p.owner=$1 FOR UPDATE OF p,u`,[owner]);
  if(conversation!==undefined){const[c]=await m.query('SELECT kind FROM assistant_conversation WHERE "userId"=$1 AND id=$2 FOR UPDATE',[owner,conversation]);if(!c||c.kind!=='assistant')throw new ServiceUnavailableException('השיחה אינה שייכת לחשבון');}
  const now=this.now(),expected=this.env().ASSISTANT_REAL_ACTION_EMAIL!.trim().toLowerCase();
  if(!r||!r.enabled||!r.free||!r.zdr||!r.submitted_text_only||!r.explicit_review||r.site!==this.env().SITE_NAME||typeof r.approval_source!=='string'||!r.approval_source.trim()||r.account_email.toLowerCase()!==expected||r.actual_email.toLowerCase()!==expected||!Number.isSafeInteger(Number(r.accepted_at))||Number(r.accepted_at)<=0||Number(r.since_ms)<Number(r.accepted_at)||now<Number(r.since_ms)||r.until_ms!==null&&now>=Number(r.until_ms))throw new ServiceUnavailableException('לא נמצאה הרשאה פעילה ומתאימה לחשבון ולשיחה');
  return r;
 }
 async assert(m:EntityManager,owner:number,conversation:number,_phase:'review'|'commit',snapshot:string){if(!/^[a-f0-9]{64}$/.test(snapshot))throw new ServiceUnavailableException();await this.grant(m,owner,conversation);}
 async afterCommit(m:EntityManager,owner:number,conversation:number,snapshot:string){await this.assert(m,owner,conversation,'commit',snapshot);}
}
/** Independent rollout flags. A configured real owner never falls back to a fixture grant. */
export class RegisteredActionScopePolicy implements AssistantActionScopePolicy{
 private readonly synthetic=new SyntheticActionScopePolicy(this.env,this.now);
 private readonly real=new RealActionScopePolicy(this.env,this.now);
 constructor(private readonly env:()=>NodeJS.ProcessEnv=()=>process.env,private readonly now:()=>number=Date.now){}
 private policy(owner:number){return realActionOwner(this.env())===owner?this.real:this.synthetic;}
 assert(m:EntityManager,o:number,c:number,p:'review'|'commit',s:string){return this.policy(o).assert(m,o,c,p,s);}
 afterCommit(m:EntityManager,o:number,c:number,s:string){return this.policy(o).afterCommit(m,o,c,s);}
}
