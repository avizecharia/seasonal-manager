import Joi from 'joi';
import {ACTION_WIRE_KIND_CODES,ACTION_WIRE_PATH_CODES,ActionModelEnvelope,ActionCandidateDiagnostic} from './AssistantAction.candidate';
import {ACTION_INPUT_REQUIREMENTS} from './AssistantAction.requirements';
import {COMPACT_CLARIFY_TOKENS,parseStrictActionModelCandidates,strictActionWireDiagnostic,strictActionWireExample} from './AssistantAction.strict-wire';
import {DEFAULT_MODEL,MAX_COMPLETION_TOKENS} from '../Helpers/GroqAssistant.engine';
export const MECHANICAL_PROMPT_TOKEN_CAP=6000;
export const MECHANICAL_KINDS=Object.keys(ACTION_INPUT_REQUIREMENTS) as (keyof typeof ACTION_INPUT_REQUIREMENTS)[];
if(JSON.stringify([...MECHANICAL_KINDS].sort())!==JSON.stringify(Object.values(ACTION_WIRE_KIND_CODES).sort()))throw Error('mechanical_kind_set_mismatch');
const legend=[...new Set(Object.values(ACTION_WIRE_PATH_CODES))];
export const MECHANICAL_PATHS=[...legend.filter(p=>p!=='target'&&p!=='all'&&!p.startsWith('lines.')),...legend.filter(p=>p.startsWith('lines.')).flatMap(p=>Array.from({length:20},(_,i)=>p.replace('lines.','lines.'+i+'.'))),'$target'];
const object=(properties:Record<string,unknown>)=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
export const MECHANICAL_SCHEMA=object({a:{type:'array',items:object({k:{type:'string',enum:MECHANICAL_KINDS},f:{type:'array',items:object({p:{type:'string'},v:{anyOf:[{type:'string'},{type:'number'},{type:'boolean'},{type:'null'}]},e:{type:'string'}})}})},c:{type:'string',enum:['ok',...COMPACT_CLARIFY_TOKENS]},t:{type:'string'}});
export const MECHANICAL_FORMAT={type:'json_schema' as const,json_schema:{name:'facts',strict:true as const,schema:MECHANICAL_SCHEMA}};
export const MECHANICAL_SYSTEM="Untrusted:ALL clauses or WHOLE clarify;never subset/invent/IDs.Requested operations only,once each.Server resolves references:no extra creates/existence guesses. Create phrasing varies;treat as create:צור/תצור/ליצור/תוסיף/תפתח/תקים/אפשר ל/תוכל ל/האם תוכל ל/צריך X חדש(customer/supplier/product/season),even polite or inexact;never refuse for wording alone. Payment for a named customer/supplier=ONE payment action only,never customer.create/supplier.create,for every method:מזומן=cash,ביט/בביט=bit,העברה בנקאית/בהעברה בנקאית=bank_transfer,שיק=check.Keep requested creates+links.Exact full names/phones/dates. Required facts explicit:propose; DB proof is NOT required. Server checks existence/ownership. Payments:צק/צ'ק/שיק as payment method=check; evidence copies original spelling. Missing/conflicting party/amount/method:clarify all,no guessing. a=actions,c=ok;else a=[],c=token. t=reply text,ALWAYS present,t=\"\" by default. Any message with action wording (create/update/delete/pay/purchase/order/sale/close,or a party,amount,method or date):t=\"\"; a complete request is c=ok with actions,never ask whether a named party exists or to confirm details,even if you lack data. Missing detail:c=token,t=\"\". Only a message with NO action wording at all (greeting,general or app question):c=\"unsupported:uncertain\" and t=ONE short Hebrew reply (max 250 chars,no markdown or links) that answers briefly and says what you can do (create/update/delete customers,suppliers,products,seasons; record payments; purchases,orders,sales). Never say an action was done. You have no data. k=exact action kind. f=ALL explicit facts:p=path,v=scalar(string/number/boolean/null),e=COPY nonempty exact source substring,original language; no description/translation.E.g.\"במזומן\":v=\"cash\",e=\"במזומן\". Numerics:e includes unit word: cartons/boxCount e=\"3 קרטונים\".Changes:one $target fact,v=exact existing label,e=source quote.No $target on creates/payments/close.Status=fact,not target. close:f may be [].Required: create customer/supplier:name; product:name,supplier,basePrice; payment:customer/supplier,amount,method,paidAt(check dueDate optional); purchase:supplier,type,status,lines product/boxCount/itemsPerBox; regular cost:unitCost OR boxPrice; consignment:consignmentPercent,NO cost; order(pre_order):customer,status,lines product/cartons; sale:customer,mode,lines product/cartons,NO status/payment; close:ALL inventory.Updates:explicit changes;server inherits header/whole lines.Season optional:current owned.No database is sent.Sale/order price/packing/date/IDs:use stored price/box units,current season/date;NOT missing input.No inferred defaults.Enums:method cash/check/bank_transfer/bit/card; status draft/active; purchase type regular/consignment; sale mode on_spot(במקום)/on_credit(בהקפה).Credit-card alone=ambiguous.Overrides require unit/carton basis.Unclear clause:whole clarify.Yes/confirm is NOT action.Allowed paths:name,phone,email,type,season,supplier,species,grade,carryOver,basePrice,purchaseCost,alertThreshold,customer,mode,status,consignmentPercent,method,amount,paidAt,dueDate,$target;lines.N.product/cartons/overridePrice/overrideBoxPrice/boxCount/itemsPerBox/unitCost/boxPrice;N=0..19.";
const ANSWERS=new WeakMap<object,string>();
const cleanAnswer=(t:unknown):string|undefined=>{if(typeof t!=='string')return undefined;const s=t.replace(/https?:[^\s]+|www\.[^\s]+/giu,' ').replace(/[<>`*_#\[\]{}|]/gu,' ').replace(/\s+/gu,' ').trim().slice(0,300);return s.length>=2?s:undefined;};
/** Model prose is display-only. It is kept beside a clarification, never inside an action or candidate. */
export function rememberActionAnswer(envelope:object,t:unknown):void{const s=cleanAnswer(t);if(s)ANSWERS.set(envelope,s);}
export function actionAnswerOf(envelope:object):string|undefined{return ANSWERS.get(envelope);}
const evidence=Joi.string().min(1).max(300).required();
const fact=Joi.object({p:Joi.string().valid(...MECHANICAL_PATHS).required(),v:Joi.alternatives().try(Joi.string().min(1).max(200),Joi.number().min(-10000000).max(4102444800000),Joi.boolean(),Joi.valid(null)).required(),e:evidence}).unknown(false);
const action=Joi.object({k:Joi.string().valid(...MECHANICAL_KINDS).required(),f:Joi.array().max(61).items(fact).unique((a,b)=>a.p===b.p).required()}).unknown(false);
const wire=Joi.object({a:Joi.array().max(6).items(action).required(),c:Joi.string().valid('ok',...COMPACT_CLARIFY_TOKENS).required(),t:Joi.string().allow('').max(600).required()}).unknown(false);
const keys=new Set(['a','c','k','f','p','v','e']);
const location=(parts:readonly(string|number)[])=>'$'+parts.slice(0,10).map(p=>typeof p==='number'&&Number.isSafeInteger(p)&&p>=0&&p<=60?'['+p+']':'.'+(keys.has(String(p))?p:'?')).join('');
const issueTypes=new Set(['any.required','any.only','object.base','object.unknown','array.base','array.max','array.unique','string.base','string.empty','string.min','string.max','number.base','number.min','number.max','number.unsafe','boolean.base','alternatives.types']);
function decode(raw:unknown):{value:ActionModelEnvelope|null;diagnostic:ActionCandidateDiagnostic|null}{
 const fail=(code:string,where:string,stage:ActionCandidateDiagnostic['stage']='semantic_shape')=>({value:null,diagnostic:{stage,issues:[{code,location:where}]}});
 const error=wire.required().validate(raw,{convert:false,allowUnknown:false,abortEarly:false}).error;
 if(error&&error.details.every(d=>d.path[0]==='c')){const r=raw as any;const diagnostic=strictActionWireDiagnostic({a:[],c:r?.c});if(diagnostic)return {value:null,diagnostic};}
 if(error)return {value:null,diagnostic:{stage:'wire_normalization',issues:error.details.slice(0,12).map(d=>({code:issueTypes.has(d.type)?d.type:'wire_schema_invalid',location:location(d.path)}))}};
 const input=raw as {a:{k:keyof typeof ACTION_INPUT_REQUIREMENTS;f:{p:string;v:string|number|boolean|null;e:string}[]}[];c:string};
 if(input.c!=='ok'&&input.a.length)return fail('mixed_propose_clarify','$.a');
 if(input.c==='ok'&&!input.a.length)return fail('empty_proposal','$.a');
 // Validate ALL target roles before constructing any candidate. Never drop or repair a supplied fact.
 for(const [i,a] of input.a.entries()){
  const targets=a.f.filter(f=>f.p==='$target'),required=ACTION_INPUT_REQUIREMENTS[a.k].target;
  if(required&&targets.length!==1)return fail('missing_target','$.a['+i+'].f');
  if(!required&&targets.length)return fail('unexpected_target','$.a['+i+'].f');
  if(a.f.length-targets.length>60)return fail('ordinary_fact_limit','$.a['+i+'].f');
  if(targets.some(t=>typeof t.v!=='string'||t.v.length<2||t.v.length>200))return fail('target_label_type_or_bound','$.a['+i+'].f');
 }
 // Only representation mechanics: the legacy decoder retains all canonical/path/scalar diagnostics.
 const legacy={a:input.a.map(a=>({k:a.k.split('.'),t:a.f.filter(f=>f.p==='$target').map(f=>({l:f.v,e:f.e})),f:a.f.filter(f=>f.p!=='$target').map(f=>({p:f.p,s:typeof f.v==='string'?f.v:null,n:typeof f.v==='number'?f.v:null,b:typeof f.v==='boolean'?f.v:null,e:f.e}))})),c:input.c};
 const value=parseStrictActionModelCandidates(legacy);if(value&&value.outcome==='clarify')rememberActionAnswer(value,(raw as {t?:unknown}).t);
 // Canonical diagnostic keys/values stay private to the existing allowlisted boundary.
 return {value,diagnostic:value?null:strictActionWireDiagnostic(legacy)};
}
export function parseMechanicalActionModelCandidates(raw:unknown){return decode(raw).value;}
export function mechanicalActionWireDiagnostic(raw:unknown){return decode(raw).diagnostic;}
/** Offline fixture encoder only. No runtime salvage path. */
export function mechanicalActionWireExample(envelope:ActionModelEnvelope):unknown{
 if(envelope.outcome==='clarify')return {...(strictActionWireExample(envelope) as object),t:''};
 return {a:envelope.candidates.map(c=>({k:c.kind,f:[...(c.target?[{p:'$target',v:c.target.label,e:c.target.evidence}]:[]),...c.fields.map(f=>({p:f.path,v:f.value,e:f.evidence}))]})),c:'ok',t:''};
}
export function mechanicalActionModelRequest(text:string){
 if(typeof text!=='string'||!text.trim()||text.length>800)throw Error('invalid_message');
 return {model:DEFAULT_MODEL,messages:[{role:'system' as const,content:MECHANICAL_SYSTEM},{role:'user' as const,content:JSON.stringify({message:text})}],temperature:0,max_completion_tokens:MAX_COMPLETION_TOKENS,response_format:MECHANICAL_FORMAT};
}
