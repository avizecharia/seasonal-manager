/** Exact allowlists only. Provider messages, failed_generation, parameters, IDs,
 * submitted text, headers and arbitrary keys never enter the result. */
const ERROR_CODES=['json_validate_failed','invalid_json_schema','invalid_request_error','rate_limit_exceeded','model_not_found','context_length_exceeded','authentication_error','invalid_api_key','permission_denied','server_error'] as const;
const ERROR_TYPES=['invalid_request_error','authentication_error','permission_error','rate_limit_error','server_error','requests','tokens'] as const;
const STRUCTURES=['error_object','missing_error_object','invalid_json','body_too_large','body_unreadable'] as const;
/** Derived observations about the provider's rejected generation: numbers and booleans only, never the text.
 * They are weak hints (a cut-off output and a wrong-shaped output can look alike), not proof of a cause. */
export type FailedGenerationShape={chars:number;parsesAsJson:boolean;endsWithBrace:boolean};
export type ProviderErrorDiagnostic={httpStatus:number;structure:typeof STRUCTURES[number];providerCode:string|null;providerType:string|null;failedGeneration?:FailedGenerationShape};
const MAX_SHAPE_CHARS=100000;
function failedGenerationShape(value:unknown):FailedGenerationShape|undefined{
 if(typeof value!=='string')return undefined;
 let parsesAsJson=false;try{JSON.parse(value);parsesAsJson=true;}catch{/* the parser message can quote content: discarded */}
 return {chars:Math.min(value.length,MAX_SHAPE_CHARS),parsesAsJson,endsWithBrace:value.trimEnd().endsWith('}')};
}
const member=(value:unknown,allowed:readonly string[])=>typeof value==='string'&&allowed.includes(value)?value:value===null||value===undefined?null:'unrecognized';
export function providerErrorFields(httpStatus:number,structure:ProviderErrorDiagnostic['structure'],raw?:unknown):ProviderErrorDiagnostic{
 const error=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw as Record<string,unknown>:{};
 const base={httpStatus,structure,providerCode:member(error.code,ERROR_CODES),providerType:member(error.type,ERROR_TYPES)};
 const shape=failedGenerationShape(error.failed_generation);
 return shape?{...base,failedGeneration:shape}:base;
}
export function parseProviderError(text:string,httpStatus:number):ProviderErrorDiagnostic{
 if(Buffer.byteLength(text,'utf8')>32768)return providerErrorFields(httpStatus,'body_too_large');
 let raw:unknown;try{raw=JSON.parse(text);}catch{return providerErrorFields(httpStatus,'invalid_json');}
 const error=raw&&typeof raw==='object'&&!Array.isArray(raw)?(raw as Record<string,unknown>).error:null;
 return error&&typeof error==='object'&&!Array.isArray(error)?providerErrorFields(httpStatus,'error_object',error):providerErrorFields(httpStatus,'missing_error_object');
}
/** Re-sanitize even an instance property at the reporting boundary. */
export function safeProviderError(value:unknown):ProviderErrorDiagnostic|null{
 if(!value||typeof value!=='object')return null;const v=value as Record<string,unknown>;
 if(!Number.isInteger(v.httpStatus)||Number(v.httpStatus)<100||Number(v.httpStatus)>599||!STRUCTURES.includes(v.structure as never))return null;
 const out=providerErrorFields(Number(v.httpStatus),v.structure as ProviderErrorDiagnostic['structure'],{code:v.providerCode,type:v.providerType});
 const g=v.failedGeneration as Record<string,unknown>|undefined;
 if(g&&typeof g==='object'&&Number.isSafeInteger(g.chars)&&Number(g.chars)>=0&&Number(g.chars)<=MAX_SHAPE_CHARS&&typeof g.parsesAsJson==='boolean'&&typeof g.endsWithBrace==='boolean')
  return {...out,failedGeneration:{chars:Number(g.chars),parsesAsJson:g.parsesAsJson,endsWithBrace:g.endsWithBrace}};
 return out;
}

/** Log-boundary guards: closed-union codes and provider-supplied numbers are re-checked at runtime, so a future code path cannot put free text or a non-integer into a log line. */
export const safeLogCode=(value:unknown):string=>typeof value==='string'&&/^[a-z0-9_]{1,40}$/.test(value)?value:'invalid_code';
export const safeLogKind=(value:unknown):string=>typeof value==='string'&&/^[a-z]{1,20}\.[a-z]{1,20}$/.test(value)?value:'invalid_kind';
export const safeLogCount=(value:unknown):number|null=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0&&value<=2_000_000?value:null;

/** Closed-set token guard for decoder issue codes and JSON locations (never values). */
export const safeLogToken=(value:unknown,pattern:RegExp,max=60):string=>typeof value==='string'&&value.length<=max&&pattern.test(value)?value:'invalid_token';
export type DecoderIssueLog={code:string;location:string;kind?:string;fieldPath?:string};
export type DecoderDiagnosticLog={stage:string;issues:DecoderIssueLog[];candidateCount:number|null;fieldCount:number|null};
export function safeDecoderDiagnostic(d:unknown):DecoderDiagnosticLog|null{
 if(!d||typeof d!=='object')return null;const v=d as Record<string,unknown>;
 const stage=['schema','semantic_shape','wire_normalization'].includes(v.stage as string)?v.stage as string:'invalid_stage';
 const issues=(Array.isArray(v.issues)?v.issues:[]).slice(0,8).map((i:unknown)=>{
  const x=(i&&typeof i==='object'?i:{}) as Record<string,unknown>;
  const out:DecoderIssueLog={code:safeLogToken(x.code,/^[A-Za-z0-9_.]+$/,48),location:safeLogToken(x.location,/^[A-Za-z0-9_.$\[\]?]+$/,60)};
  if(x.kind!==undefined)out.kind=safeLogKind(x.kind);
  if(x.fieldPath!==undefined)out.fieldPath=safeLogToken(x.fieldPath,/^[A-Za-z0-9_.]+$/,40);
  return out;});
 return {stage,issues,candidateCount:safeLogCount(v.candidateCount),fieldCount:safeLogCount(v.fieldCount)};
}
/** Derived facts about an HTTP-success response whose model answer was unusable. Numbers, booleans and a closed finish enum only. */
export type ResponseShape={bodyJson:boolean;choices:number|null;finish:'stop'|'length'|'tool_calls'|'content_filter'|'other'|'absent';contentIsString:boolean;contentChars:number|null;contentParses:boolean|null;contentEndsWithBrace:boolean|null};
const FINISH=['stop','length','tool_calls','content_filter'] as const;
export function responseShape(envelope:unknown,bodyJson:boolean,contentParses:boolean|null=null):ResponseShape{
 const e=envelope&&typeof envelope==='object'?envelope as {choices?:unknown}:{};
 const choices=Array.isArray(e.choices)?e.choices:null;
 const c0=(choices?.[0]&&typeof choices[0]==='object'?choices[0]:{}) as {finish_reason?:unknown;message?:{content?:unknown}};
 const content=c0.message&&typeof c0.message==='object'?c0.message.content:undefined;
 const finish=c0.finish_reason===undefined||c0.finish_reason===null?'absent':(FINISH as readonly unknown[]).includes(c0.finish_reason)?c0.finish_reason as ResponseShape['finish']:'other';
 return {bodyJson,choices:choices?Math.min(choices.length,9):null,finish,contentIsString:typeof content==='string',contentChars:typeof content==='string'?Math.min(content.length,100000):null,contentParses,contentEndsWithBrace:typeof content==='string'?content.trimEnd().endsWith('}'):null};
}
/** Re-validate at the log boundary so a shape object can never carry anything else. */
export function safeResponseShape(v:unknown):ResponseShape|null{
 if(!v||typeof v!=='object')return null;const s=v as Record<string,unknown>;
 const bool=(x:unknown)=>typeof x==='boolean'?x:null;
 return {bodyJson:s.bodyJson===true,choices:typeof s.choices==='number'&&Number.isInteger(s.choices)&&s.choices>=0&&s.choices<=9?s.choices:null,
  finish:(['stop','length','tool_calls','content_filter','other','absent'] as const).includes(s.finish as never)?s.finish as ResponseShape['finish']:'other',
  contentIsString:s.contentIsString===true,contentChars:safeLogCount(s.contentChars),contentParses:bool(s.contentParses),contentEndsWithBrace:bool(s.contentEndsWithBrace)};
}
