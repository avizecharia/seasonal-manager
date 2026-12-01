import {SingleDiagnosticReservation,singleDiagnosticRowAllows} from '../Helpers/Assistant.single-diagnostic';
import {FINAL18_CAMPAIGN,FINAL18_MAX_CALLS,Final18Reservation,payloadSha256,final18RowAllows} from '../Helpers/Assistant.final18-v11-qa';
import {ProposalDiagnosticError} from '../Helpers/Assistant.proposal-diagnostics';
import {RealActionScopePolicy,realActionOwner} from './AssistantAction.real-policy';
import {DataSource} from 'typeorm';
import {ManagedActionCandidateInterpreter,ManagedActionInput,ManagedActionScope,GENERAL_ACTION_QUALIFICATION_CAP} from './AssistantAction.interpreter';
import {PostgresTokenLedger} from '../Helpers/Assistant.ledger';
import {assistantBusinessSnapshot} from './AssistantAction.core';
import {SyntheticActionScopePolicy} from './AssistantActionScope.policy';
import {ProposalFetch} from '../Helpers/GroqProposal.transport';
import {INTERPRET_EFFORT_SINCE} from '../Helpers/GroqProposal.transport';
/** Explicit fixed-message roster, separate from write scope. No rows/key/gates
 * are provisioned by application code or exposed over HTTP. */
export const ACTION_MODEL_SCOPE_DDL=`CREATE TABLE assistant_action_model_scope(
 owner integer NOT NULL, conversation integer NOT NULL, enabled boolean NOT NULL DEFAULT false,
 free boolean NOT NULL DEFAULT false,zdr boolean NOT NULL DEFAULT false,
 since_ms bigint NOT NULL,until_ms bigint NOT NULL,
 payloads jsonb NOT NULL CHECK(jsonb_typeof(payloads)='array'),
 PRIMARY KEY(owner,conversation),
 FOREIGN KEY(owner,conversation) REFERENCES assistant_conversation("userId",id) ON DELETE CASCADE,
 CHECK(until_ms>since_ms AND until_ms-since_ms<=1200000))`;
export const DEV_QWEN_ACTION_PROFILE='qwen3.8-27b-full26-low700-v1';
export const REAL_QWEN_ACTION_PROFILE=DEV_QWEN_ACTION_PROFILE;
export const FREE_CHAT_SENTINEL='*free-chat-owner11*';
const inputKey=(i:ManagedActionInput)=>JSON.stringify([i.ownerId,i.conversationId,i.text]);
export class RegisteredActionInterpreter extends ManagedActionCandidateInterpreter{
 private readonly scopes:Map<string,ManagedActionScope>;
 private readonly realScopes=new Map<string,ManagedActionScope>();
 constructor(private readonly ds:DataSource,ledger:PostgresTokenLedger,private readonly environment:()=>NodeJS.ProcessEnv=()=>process.env,private readonly clock:()=>number=Date.now,doFetch?:ProposalFetch){
  const scopes=new Map<string,ManagedActionScope>();
  super(ledger,i=>i&&environment().ASSISTANT_ACTION_MODEL_ENABLED==='1'?scopes.get(inputKey(i))??null:null,()=>environment().GROQ_API_KEY??'',environment,doFetch,clock);
  this.scopes=scopes;
 }
 private devQwenProfile(): 'default'|'qwen'|null{
  const env=this.environment(),profile=env.ASSISTANT_ACTION_DEV_MODEL_PROFILE;
  if(profile===undefined)return 'default';
  if(env.ASSISTANT_REAL_ACTION_MODEL_PROFILE!==undefined)return null;
  if(profile!==DEV_QWEN_ACTION_PROFILE||env.SITE_NAME!=='seasonal-manager-dev'||env.ASSISTANT_REAL_ACTIONS_ENABLED==='1'||env.ASSISTANT_FINAL18_QA_ENABLED==='1'||env.ASSISTANT_SINGLE_DIAGNOSTIC_ENABLED==='1')return null;
  return 'qwen';
 }
 private realModelProfile(i?:ManagedActionInput):'default'|'qwen'|null{
  const env=this.environment(),profile=env.ASSISTANT_REAL_ACTION_MODEL_PROFILE;
  if(profile===undefined)return 'default';
  if(profile!==REAL_QWEN_ACTION_PROFILE||env.ASSISTANT_ACTION_DEV_MODEL_PROFILE!==undefined||env.ASSISTANT_FINAL18_QA_ENABLED==='1'||env.ASSISTANT_SINGLE_DIAGNOSTIC_ENABLED==='1')return null;
  // The selector never broadens an owner grant. Other accounts retain GPT/denial.
  return i&&realActionOwner(env)===i.ownerId?'qwen':'default';
 }
 protected override exactTransportModel(i?:ManagedActionInput): 'openai/gpt-oss-120b'|'qwen/qwen3.8-27b'{return this.realModelProfile(i)==='qwen'||this.devQwenProfile()==='qwen'?'qwen/qwen3.8-27b':'openai/gpt-oss-120b';}
 protected override modelRequest(text:string,legacyDiagnostic:boolean,i?:ManagedActionInput){
  const request=super.modelRequest(text,legacyDiagnostic,i);
  if(this.exactTransportModel(i)==='qwen/qwen3.8-27b'&&!legacyDiagnostic)return {...request,model:'qwen/qwen3.8-27b'};
  return request;
 }
 protected override async validateLiveGrant(i:ManagedActionInput):Promise<void>{
  if(realActionOwner(this.environment())!==i.ownerId)return;
  // Read actual grant/account/conversation before fetch and before accepted result.
  // The synchronous stream gate remains an environment/scope fingerprint check.
  await this.ds.transaction(m=>new RealActionScopePolicy(this.environment,this.clock).grant(m,i.ownerId,i.conversationId));
 }
 protected override config(i:ManagedActionInput):ManagedActionScope|null{
  if(this.devQwenProfile()===null||this.realModelProfile(i)===null)return null;
  const c=this.realScopes?.get(inputKey(i)),env=this.environment(),now=this.clock();
  if(env.ASSISTANT_SINGLE_DIAGNOSTIC_ENABLED==='1'&&env.ASSISTANT_REAL_ACTIONS_ENABLED==='1')return null;
  if(realActionOwner(env)===i.ownerId){
   if(env.ASSISTANT_FINAL18_QA_ENABLED==='1'||env.ASSISTANT_SINGLE_DIAGNOSTIC_ENABLED==='1')return null;
   if(!c||env.ASSISTANT_ACTION_MODEL_ENABLED!=='1'||!env.GROQ_API_KEY||!c.enabled||!c.freeVerified||!c.zdrVerified||c.site!==env.SITE_NAME||c.ownerId!==i.ownerId||now<c.since||now>=c.until||!c.conversations.includes(i.conversationId)||!c.syntheticPayloads.includes(JSON.stringify({message:i.text}))||['ASSISTANT_ENGINE_ENABLED','ASSISTANT_PROPOSAL_ENABLED','ASSISTANT_SAVE_ENABLED','ASSISTANT_CUSTOMER_SAVE_ENABLED','ASSISTANT_CUSTOMER_SAVE_LOCAL','ASSISTANT_INTERPRET_ENABLED','ASSISTANT_CUSTOMER_INTERPRET_ENABLED','ASSISTANT_SUPPLIER_INTERPRET_ENABLED','ASSISTANT_PURCHASE_INTERPRET_ENABLED'].some(g=>env[g]==='1'))return null;
   return c;
  }
  return super.config(i);
 }
 protected override callCap(c:ManagedActionScope){
  // Operational daily limit, not a fresh campaign that erases old attempts.
  return realActionOwner(this.environment())===c.ownerId?{sinceMs:this.clock()-86400000,maxCalls:20}:super.callCap(c);
 }
 override enabled(i:ManagedActionInput){return this.environment().ASSISTANT_ACTION_MODEL_ENABLED==='1'&&super.enabled(i);}
 override async interpret(i:ManagedActionInput){
  await this.prepare(i);const real=realActionOwner(this.environment())===i.ownerId;
  const result=await super.interpret(i);
  if(real||this.scopes.get(inputKey(i))?.qaAllowance||this.scopes.get(inputKey(i))?.diagnosticAllowance){await this.prepare(i);if(!this.enabled(i))throw new ProposalDiagnosticError('interpretation_disabled');}
  return result;
 }
 override async prepare(i:ManagedActionInput){
  this.scopes.delete(inputKey(i));this.realScopes.delete(inputKey(i));
  const env=this.environment();
  if(env.ASSISTANT_SINGLE_DIAGNOSTIC_ENABLED==='1'&&env.ASSISTANT_REAL_ACTIONS_ENABLED==='1')return;
  if(realActionOwner(env)===i.ownerId){
   if(env.ASSISTANT_ACTION_MODEL_ENABLED!=='1'||!env.GROQ_API_KEY)return;
   try{
    const row=await this.ds.transaction(async m=>{
     await m.query('SELECT pg_advisory_xact_lock(7311002,$1)',[i.ownerId]);
     return new RealActionScopePolicy(this.environment,this.clock).grant(m,i.ownerId,i.conversationId);
    });
    this.realScopes.set(inputKey(i),{enabled:true,site:'seasonal-manager-dev',campaign:'general_action_candidates',freeVerified:true,zdrVerified:true,ownerId:i.ownerId,since:Number(row.since_ms),until:row.until_ms===null?Number.MAX_SAFE_INTEGER:Number(row.until_ms),budgetSince:INTERPRET_EFFORT_SINCE,maxCalls:20,conversations:[i.conversationId],syntheticPayloads:[JSON.stringify({message:i.text})]});
   }catch{this.realScopes.delete(inputKey(i));}return;
  }
  if(env.SITE_NAME!=='seasonal-manager-dev'||env.ASSISTANT_ACTION_MODEL_ENABLED!=='1'||env.ASSISTANT_ACTIONS_ENABLED!=='1'||!env.GROQ_API_KEY)return;
  if(i.ownerId!==11){
   // Additive path for every owner other than 11: no per-owner scope row or window; the window is synthesized per call.
   // The synthetic owner's path below is unchanged. Special lanes (diagnostic, QA) stay owner-11 only.
   if(env.ASSISTANT_SINGLE_DIAGNOSTIC_ENABLED==='1'||env.ASSISTANT_FINAL18_QA_ENABLED==='1')return;
   const now=this.clock();
   this.scopes.set(inputKey(i),{enabled:true,site:'seasonal-manager-dev',campaign:'general_action_candidates',freeVerified:true,zdrVerified:true,ownerId:i.ownerId,since:now-30000,until:now+1140000,budgetSince:INTERPRET_EFFORT_SINCE,maxCalls:GENERAL_ACTION_QUALIFICATION_CAP,conversations:[i.conversationId],syntheticPayloads:[JSON.stringify({message:i.text})]} as ManagedActionScope);
   return;
  }
  try{
   const scope=await this.ds.transaction(async m=>{
    await m.query('SELECT pg_advisory_xact_lock(7311002,$1)',[i.ownerId]);
    await m.query('SELECT id FROM app_user WHERE id=$1 FOR UPDATE',[i.ownerId]);
    const snapshot=await assistantBusinessSnapshot(m,i.ownerId);
    await new SyntheticActionScopePolicy(this.environment,this.clock).assert(m,i.ownerId,i.conversationId,'review',snapshot);
    if(env.ASSISTANT_SINGLE_DIAGNOSTIC_ENABLED==='1'){
     if((await m.query('SELECT id FROM assistant_final18_qa_allowance WHERE enabled LIMIT 1')).length)return null;
     const [row]=await m.query('SELECT * FROM assistant_action_diagnostic_allowance FOR UPDATE');
     const request:SingleDiagnosticReservation={allowanceId:row?.id,ownerId:i.ownerId,conversationId:i.conversationId,payloadSha256:payloadSha256(i.text)};
     if(!singleDiagnosticRowAllows(row,request,this.clock(),env))return null;
     return {enabled:true,site:'seasonal-manager-dev',campaign:'general_action_candidates',freeVerified:true,zdrVerified:true,ownerId:11,since:Number(row.since_ms),until:Number(row.until_ms),budgetSince:INTERPRET_EFFORT_SINCE,maxCalls:1,conversations:[i.conversationId],syntheticPayloads:[JSON.stringify({message:i.text})],diagnosticAllowance:request} as ManagedActionScope;
    }
    if(env.ASSISTANT_FINAL18_QA_ENABLED==='1'){
     const [qa]=await m.query('SELECT * FROM assistant_final18_qa_allowance WHERE campaign_id=$1 FOR UPDATE',[FINAL18_CAMPAIGN]);
     const request:Final18Reservation={allowanceId:qa?.id,ownerId:i.ownerId,conversationId:i.conversationId,payloadSha256:payloadSha256(i.text)};
     if(final18RowAllows(qa,request,this.clock(),env))return {enabled:true,site:'seasonal-manager-dev',campaign:'general_action_candidates',freeVerified:true,zdrVerified:true,ownerId:11,since:Number(qa.since_ms),until:Number(qa.until_ms),budgetSince:INTERPRET_EFFORT_SINCE,maxCalls:FINAL18_MAX_CALLS,conversations:[i.conversationId],syntheticPayloads:[JSON.stringify({message:i.text})],qaAllowance:request} as ManagedActionScope;
     // The explicit qualification lane never borrows an older campaign when
     // its grant is disabled, expired, malformed or off-roster.
     return null;
    }

    const rows=await m.query('SELECT * FROM assistant_action_model_scope WHERE owner=$1 AND conversation=$2 FOR UPDATE',[i.ownerId,i.conversationId]);
    const row=rows[0]??(i.ownerId===11?(await m.query('SELECT * FROM assistant_action_model_scope WHERE owner=$1 AND payloads @> $2::jsonb ORDER BY since_ms DESC LIMIT 1 FOR UPDATE',[i.ownerId,JSON.stringify([FREE_CHAT_SENTINEL])]))[0]:undefined);
    const now=this.clock(),payload=JSON.stringify({message:i.text});
    if(!row||!row.enabled||!row.free||!row.zdr||now<Number(row.since_ms)||now>=Number(row.until_ms)||Number(row.until_ms)-Number(row.since_ms)>1200000||!Array.isArray(row.payloads)||row.payloads.length>100||!row.payloads.every((p:unknown)=>typeof p==='string'&&p.length<=2000)||!(i.ownerId===11&&row.payloads.includes(FREE_CHAT_SENTINEL)||row.payloads.includes(payload)))return null;
    return {enabled:true,site:'seasonal-manager-dev',campaign:'general_action_candidates',freeVerified:true,zdrVerified:true,ownerId:i.ownerId,since:Number(row.since_ms),until:Number(row.until_ms),budgetSince:INTERPRET_EFFORT_SINCE,maxCalls:GENERAL_ACTION_QUALIFICATION_CAP,conversations:[i.conversationId],syntheticPayloads:[payload]} as ManagedActionScope;
   });
   if(scope){this.scopes.set(inputKey(i),scope);}
  }catch{this.scopes.delete(inputKey(i));}
 }
}
