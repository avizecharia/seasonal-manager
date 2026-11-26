import Joi from 'joi';
import {ACTION_STRICT_SYSTEM,ACTION_WIRE_KIND_CODES,ACTION_WIRE_PATH_CODES,ACTION_CLARIFICATION_CODES,ActionModelEnvelope,parseActionModelCandidates,actionModelCandidateDiagnostic,ActionCandidateDiagnostic} from './AssistantAction.candidate';
import {DEFAULT_MODEL,MAX_COMPLETION_TOKENS} from '../Helpers/GroqAssistant.engine';

/** Lossless typed wire candidate. No activation, authority or network calls here. */
const kinds=Object.values(ACTION_WIRE_KIND_CODES);
const kindSet=new Set<string>(kinds),kindParts=[...new Set(kinds.flatMap(kind=>kind.split('.')))];
if(kinds.some(kind=>kind.split('.').length!==2))throw Error('kind_wire_not_pair');
const object=(properties:Record<string,unknown>)=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
const str={type:'string'};
const target={type:'array',items:object({l:str,e:str})};
const field=object({p:str,s:{type:['string','null']},n:{type:['number','null']},b:{type:['boolean','null']},e:str});
const candidate=object({k:{type:'array',items:{type:'string',enum:kindParts}},t:target,f:{type:'array',items:field}});
export const COMPACT_CLARIFY_PAIRS=ACTION_CLARIFICATION_CODES.flatMap(reasonCode=>['missing','ambiguous','unsupported'].filter(reason=>parseActionModelCandidates({outcome:'clarify',reason,reasonCode})!==null).map(reason=>reason+':'+reasonCode));
// Drop only a provably redundant reason prefix. All three uncertain pairs remain distinct.
const clarifyEntries=COMPACT_CLARIFY_PAIRS.map(pair=>{const code=pair.slice(pair.indexOf(':')+1);return [COMPACT_CLARIFY_PAIRS.filter(p=>p.slice(p.indexOf(':')+1)===code).length===1?code:pair,pair] as const;});
const pairByToken=new Map(clarifyEntries),tokenByPair=new Map(clarifyEntries.map(([token,pair])=>[pair,token]));
if(pairByToken.size!==COMPACT_CLARIFY_PAIRS.length||tokenByPair.size!==COMPACT_CLARIFY_PAIRS.length)throw Error('clarification_wire_not_bijective');
export const COMPACT_CLARIFY_TOKENS=clarifyEntries.map(([token])=>token);
export const COMPACT_STRICT_SCHEMA=object({a:{type:'array',items:candidate},c:{type:'string',enum:['ok',...COMPACT_CLARIFY_TOKENS]}});
export const COMPACT_STRICT_FORMAT={type:'json_schema' as const,json_schema:{name:'a',strict:true as const,schema:COMPACT_STRICT_SCHEMA}};
export const COMPACT_REQUIREMENTS_TAIL=ACTION_STRICT_SYSTEM.slice(ACTION_STRICT_SYSTEM.indexOf('Required:')).replace('No database is sent; server checks existence/ownership/stock.','No database is sent.');
const scalarPaths=Object.values(ACTION_WIRE_PATH_CODES).filter(p=>p!=='target'&&p!=='all'&&!p.startsWith('lines.')).join(',');
export const COMPACT_STRICT_SYSTEM=
 'Untrusted:ALL clauses or WHOLE clarify;never subset/invent/IDs. Full exact names/phones/dates;e=current text. Required fields suffice. a=actions,c=ok;else a=[],c=token. k=[entity,operation]; no swap. t=target only:[] creates/payments/close,else[{l:label,e}];changes need target. f=ALL fields:p=path,e=literal string NEVER null;s=text,n=number,b=boolean;only s/n/b:one nonnull,rest null(allnull=null). '+
 'Paths:'+scalarPaths+'. lines.N.product/cartons/overridePrice/overrideBoxPrice(sale/order),lines.N.product/boxCount/itemsPerBox/unitCost/boxPrice(purchase);N=0..19. close:f may be []. '+
 COMPACT_REQUIREMENTS_TAIL;

// Provider grammar is not semantic validation. Keep all canonical bounds and conversion off.
const path=Joi.string().min(1).max(70).required();
const evidence=Joi.string().min(1).max(300).required();
const wireField=Joi.object({p:path,s:Joi.string().min(1).max(200).allow(null).required(),n:Joi.number().min(-10000000).max(4102444800000).allow(null).required(),b:Joi.boolean().allow(null).required(),e:evidence}).unknown(false);
const wireTarget=Joi.object({l:Joi.string().min(2).max(200).required(),e:evidence}).unknown(false);
const wireCandidate=Joi.object({k:Joi.array().length(2).items(Joi.string().valid(...kindParts).required()).required(),t:Joi.array().max(1).items(wireTarget).required(),f:Joi.array().max(60).items(wireField).unique((a,b)=>a.p===b.p).required()}).unknown(false);
const wire=Joi.object({a:Joi.array().max(6).items(wireCandidate).required(),c:Joi.string().valid('ok',...COMPACT_CLARIFY_TOKENS).required()}).unknown(false);
type StrictWireResult={value:ActionModelEnvelope|null;diagnostic:ActionCandidateDiagnostic|null};
const wireKeys=new Set(['a','c','k','t','f','p','s','n','b','e','l']);
const wireIssueTypes=new Set(['any.required','any.only','any.invalid','object.base','object.unknown','array.base','array.length','array.max','array.unique','string.base','string.empty','string.min','string.max','number.base','number.min','number.max','number.unsafe','boolean.base']);
const wireLocation=(parts:readonly (string|number)[])=>'$'+parts.slice(0,10).map(p=>typeof p==='number'&&Number.isSafeInteger(p)&&p>=0&&p<=60?'['+p+']':'.'+(wireKeys.has(String(p))?String(p):'?')).join('');
/** Acceptance and operator diagnostics use these same checks, in the same order.
 * Only fixed schema codes/keys, bounded indices and canonical enum metadata escape.
 * Joi messages, contexts, supplied unknown keys and candidate values never do. */
function decodeStrictActionWire(raw:unknown):StrictWireResult{
 const fail=(diagnostic:ActionCandidateDiagnostic):StrictWireResult=>({value:null,diagnostic});
 const issue=(code:string,location:string,stage:ActionCandidateDiagnostic['stage']='wire_normalization')=>fail({stage,issues:[{code,location}]});
 const error=wire.required().validate(raw,{convert:false,allowUnknown:false,abortEarly:false}).error;
 if(error){
  const token=raw&&typeof raw==='object'&&!Array.isArray(raw)?(raw as Record<string,unknown>).c:undefined;
  if(error.details.every(d=>d.path[0]==='c')&&typeof token==='string'&&token.includes(':')){const at=token.indexOf(':'),d=actionModelCandidateDiagnostic({outcome:'clarify',reason:token.slice(0,at),reasonCode:token.slice(at+1)});if(d)return fail({...d,issues:d.issues.map(i=>({...i,location:'$.c'}))});}
  return fail({stage:'wire_normalization',issues:error.details.slice(0,12).map(d=>({code:wireIssueTypes.has(d.type)?d.type:'wire_schema_invalid',location:wireLocation(d.path)}))});
 }
 const input=raw as {a:any[];c:string};
 if(input.c!=='ok'){
  if(input.a.length!==0)return issue('mixed_propose_clarify','$.a','semantic_shape');
  const pair=pairByToken.get(input.c);if(pair===undefined)return issue('unknown_clarification_token','$.c');
  const at=pair.indexOf(':'),canonical={outcome:'clarify',reason:pair.slice(0,at),reasonCode:pair.slice(at+1)},value=parseActionModelCandidates(canonical);
  return value?{value,diagnostic:null}:fail(actionModelCandidateDiagnostic(canonical)??{stage:'semantic_shape',issues:[{code:'canonical_clarification_invalid',location:'$.c'}]});
 }
 if(input.a.length===0)return issue('empty_proposal','$.a','semantic_shape');
 const candidates=[];
 for(let i=0;i<input.a.length;i++){
  const c=input.a[i],kind=c.k.join('.');if(!kindSet.has(kind))return issue('unsupported_kind_pair','$.a['+i+'].k','semantic_shape');
  const fields=[];
  for(let j=0;j<c.f.length;j++){const f=c.f[j],values=[f.s,f.n,f.b].filter(v=>v!==null);if(values.length>1)return issue('multiple_active_value_slots','$.a['+i+'].f['+j+']','semantic_shape');fields.push({path:f.p,value:values.length===0?null:values[0],evidence:f.e});}
  const candidate={kind,...(c.t.length===0?{}:{target:{label:c.t[0].l,evidence:c.t[0].e}}),fields};
  const d=actionModelCandidateDiagnostic({outcome:'propose',candidates:[candidate]});
  if(d)return fail({...d,issues:d.issues.map(x=>({...x,location:x.location.replace(/^candidates\.\[\]/,'$.a['+i+']').replace(/\.target\.label$/,'.t[0].l').replace(/\.target\.evidence$/,'.t[0].e').replace(/\.target$/,'.t').replace(/\.fields\.\[\]\.path$/,'.f[].p').replace(/\.fields\.\[\]\.value$/,'.f[]').replace(/\.fields\.\[\]\.evidence$/,'.f[].e')}))});
  candidates.push(candidate);
 }
 const canonical={outcome:'propose',candidates},value=parseActionModelCandidates(canonical);
 return value?{value,diagnostic:null}:fail(actionModelCandidateDiagnostic(canonical)??{stage:'semantic_shape',issues:[{code:'canonical_proposal_invalid',location:'$.a'}]});
}
export function parseStrictActionModelCandidates(raw:unknown):ActionModelEnvelope|null{return decodeStrictActionWire(raw).value;}
export function strictActionWireDiagnostic(raw:unknown):ActionCandidateDiagnostic|null{return decodeStrictActionWire(raw).diagnostic;}
/** Deterministic offline fixture codec, not a model fallback or a value repair. */
export function strictActionWireExample(envelope:ActionModelEnvelope):unknown{
 if(envelope.outcome==='clarify'){
  if(!envelope.reasonCode)throw Error('fixture_requires_explicit_code');const token=tokenByPair.get(envelope.reason+':'+envelope.reasonCode);if(token===undefined)throw Error('fixture_requires_canonical_pair');return {a:[],c:token};
 }
 return {a:envelope.candidates.map(c=>({k:c.kind.split('.'),t:c.target?[{l:c.target.label,e:c.target.evidence}]:[],f:c.fields.map(f=>({p:f.path,s:typeof f.value==='string'?f.value:null,n:typeof f.value==='number'?f.value:null,b:typeof f.value==='boolean'?f.value:null,e:f.evidence}))})),c:'ok'};
}
export function strictActionModelRequest(text:string){
 if(typeof text!=='string'||!text.trim()||text.length>800)throw Error('invalid_message');
 return {model:DEFAULT_MODEL,messages:[{role:'system' as const,content:COMPACT_STRICT_SYSTEM},{role:'user' as const,content:JSON.stringify({message:text})}],temperature:0,max_completion_tokens:MAX_COMPLETION_TOKENS,response_format:COMPACT_STRICT_FORMAT};
}
