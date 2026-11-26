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
