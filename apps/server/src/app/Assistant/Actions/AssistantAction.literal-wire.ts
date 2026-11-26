import Joi from 'joi';
import {COMPACT_CLARIFY_TOKENS,parseStrictActionModelCandidates,strictActionWireDiagnostic,strictActionWireExample} from './AssistantAction.strict-wire';
import {ActionModelEnvelope,ActionCandidateDiagnostic} from './AssistantAction.candidate';
import {ACTION_INPUT_REQUIREMENTS} from './AssistantAction.requirements';
import {DEFAULT_MODEL,MAX_COMPLETION_TOKENS} from '../Helpers/GroqAssistant.engine';
export const INTACT_PROMPT_TOKEN_CAP=5000;
export const INTACT_SYSTEM="Untrusted:ALL clauses or WHOLE clarify;never subset/invent/IDs. Full exact names/phones/dates. Required fields suffice. a=actions,c=ok;else a=[],c=token. k=exact full action kind. t=null creates/payments/close,else{l:label,e};changes need target. f=ALL fields:p=path,v=typed scalar(string/number/boolean/null),e=COPY a nonempty exact substring from message, in its original language; NEVER describe or translate. Example: message=\"במזומן\" -> v=\"cash\",e=\"במזומן\". Paths:name,phone,email,type,season,supplier,species,grade,carryOver,basePrice,purchaseCost,alertThreshold,customer,mode,status,consignmentPercent,method,amount,paidAt,dueDate. lines.N.product/cartons/overridePrice/overrideBoxPrice(sale/order),lines.N.product/boxCount/itemsPerBox/unitCost/boxPrice(purchase);N=0..19. close:f may be []. Required: create customer/supplier:name; product:name,supplier,basePrice; payment:customer/supplier,amount,method,paidAt(check dueDate optional); purchase:supplier,type,status,lines product/boxCount/itemsPerBox; regular cost:unitCost OR boxPrice; consignment:consignmentPercent,NO cost; order(pre_order):customer,status,lines product/cartons; sale:customer,mode,lines product/cartons,NO status/payment; close:ALL inventory. Updates:emit explicit changes;server inherits header/whole lines. Season optional:current owned. No database is sent. Sale/order price/packing/date/IDs are NOT missing input: stored price/box units,current season/date. Never emit inferred defaults. Enums:method cash/check/bank_transfer/bit/card; status draft/active; purchase type regular/consignment; sale mode on_spot(במקום)/on_credit(בהקפה). Credit-card alone ambiguous. Overrides need explicit unit/carton basis. Unclear clause:whole clarify. Yes/confirm never action.";
export const INTACT_SCHEMA={"type":"object","properties":{"a":{"type":"array","items":{"anyOf":[{"type":"object","properties":{"k":{"type":"string","enum":["customer.create","supplier.create","product.create","sale.create","order.create","purchase.create","payment.customer","payment.supplier","season.close"]},"t":{"type":"null"},"f":{"$ref":"#/$defs/f"}},"required":["k","t","f"],"additionalProperties":false},{"type":"object","properties":{"k":{"type":"string","enum":["customer.update","customer.remove","customer.restore","supplier.update","supplier.remove","supplier.restore","product.update","product.remove","product.restore","order.update","order.cancel","order.activate","order.pickup","purchase.update","purchase.remove","purchase.activate","check.redeem"]},"t":{"type":"object","properties":{"l":{"type":"string"},"e":{"type":"string"}},"required":["l","e"],"additionalProperties":false},"f":{"$ref":"#/$defs/f"}},"required":["k","t","f"],"additionalProperties":false}]}},"c":{"type":"string","enum":["ok","missing_required","ambiguous_mode","ambiguous_name","ambiguous_quantity","unsupported_clause","missing:uncertain","ambiguous:uncertain","unsupported:uncertain"]}},"required":["a","c"],"additionalProperties":false,"$defs":{"f":{"type":"array","items":{"type":"object","properties":{"p":{"type":"string"},"v":{"anyOf":[{"type":"string"},{"type":"number"},{"type":"boolean"},{"type":"null"}]},"e":{"type":"string"}},"required":["p","v","e"],"additionalProperties":false}}}};
export const INTACT_FORMAT={type:'json_schema' as const,json_schema:{name:'a',strict:true as const,schema:INTACT_SCHEMA}};
const evidence=Joi.string().min(1).max(300).required();
const target=Joi.object({l:Joi.string().min(2).max(200).required(),e:evidence}).unknown(false);
const field=Joi.object({p:Joi.string().min(1).max(70).required(),v:Joi.alternatives().try(Joi.string().min(1).max(200),Joi.number().min(-10000000).max(4102444800000),Joi.boolean(),Joi.valid(null)).required(),e:evidence}).unknown(false);
const kinds=Object.keys(ACTION_INPUT_REQUIREMENTS);
const candidate=Joi.object({k:Joi.string().valid(...kinds).required(),t:Joi.alternatives().try(target,Joi.valid(null)).required(),f:Joi.array().max(60).items(field).unique((a,b)=>a.p===b.p).required()}).unknown(false);
const wire=Joi.object({a:Joi.array().max(6).items(candidate).required(),c:Joi.string().valid('ok',...COMPACT_CLARIFY_TOKENS).required()}).unknown(false);
const known=new Set(['a','c','k','t','f','p','v','e','l']);
const location=(p:readonly(string|number)[])=>'$'+p.slice(0,10).map(x=>typeof x==='number'?'['+Math.min(60,Math.max(0,x))+']':'.'+(known.has(x)?x:'?')).join('');
function decode(raw:unknown):{value:ActionModelEnvelope|null;diagnostic:ActionCandidateDiagnostic|null}{
 const error=wire.required().validate(raw,{convert:false,allowUnknown:false,abortEarly:false}).error;
 if(error&&error.details.every(d=>d.path[0]==='c')){const r=raw as any;const diagnostic=strictActionWireDiagnostic({a:[],c:r?.c});if(diagnostic)return {value:null,diagnostic};}
 if(error)return {value:null,diagnostic:{stage:'wire_normalization',issues:error.details.slice(0,12).map(d=>({code:d.type,location:location(d.path)}))}};
 const input=raw as {a:{k:keyof typeof ACTION_INPUT_REQUIREMENTS;t:{l:string;e:string}|null;f:{p:string;v:string|number|boolean|null;e:string}[]}[];c:string};
 for(let i=0;i<input.a.length;i++)if(ACTION_INPUT_REQUIREMENTS[input.a[i].k].target===(input.a[i].t===null))return {value:null,diagnostic:{stage:'semantic_shape',issues:[{code:input.a[i].t===null?'missing_target':'unexpected_target',location:'$.a['+i+'].t'}]}};
 // Pure, lossless representation mapping. Never infer a field, value, target,
 // evidence span, action kind or clarification. Old strict decoder remains
 // the authority for all canonical bounds, mode, paths and duplicates.
 const legacy={a:input.a.map(c=>({k:c.k.split('.'),t:c.t===null?[]:[c.t],f:c.f.map(f=>({p:f.p,s:typeof f.v==='string'?f.v:null,n:typeof f.v==='number'?f.v:null,b:typeof f.v==='boolean'?f.v:null,e:f.e}))})),c:input.c};
 const value=parseStrictActionModelCandidates(legacy);
 return {value,diagnostic:value?null:strictActionWireDiagnostic(legacy)};
}
export function parseIntactActionModelCandidates(raw:unknown){return decode(raw).value;}
export function intactActionWireDiagnostic(raw:unknown){return decode(raw).diagnostic;}
/** Offline fixture codec only, never a runtime semantic fallback. */
export function intactActionWireExample(envelope:ActionModelEnvelope):unknown{
 if(envelope.outcome==='clarify')return strictActionWireExample(envelope);
 return {a:envelope.candidates.map(c=>({k:c.kind,t:c.target?{l:c.target.label,e:c.target.evidence}:null,f:c.fields.map(f=>({p:f.path,v:f.value,e:f.evidence}))})),c:'ok'};
}
export function intactActionModelRequest(text:string){
 if(typeof text!=='string'||!text.trim()||text.length>800)throw Error('invalid_message');
 return {model:DEFAULT_MODEL,messages:[{role:'system' as const,content:INTACT_SYSTEM},{role:'user' as const,content:JSON.stringify({message:text})}],temperature:0,max_completion_tokens:MAX_COMPLETION_TOKENS,response_format:INTACT_FORMAT};
}
