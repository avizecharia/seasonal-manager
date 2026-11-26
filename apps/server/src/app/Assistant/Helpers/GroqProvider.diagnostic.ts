/** Exact allowlists only. Provider messages, failed_generation, parameters, IDs,
 * submitted text, headers and arbitrary keys never enter the result. */
const ERROR_CODES=['json_validate_failed','invalid_json_schema','invalid_request_error','rate_limit_exceeded','model_not_found','context_length_exceeded','authentication_error','invalid_api_key','permission_denied','server_error'] as const;
const ERROR_TYPES=['invalid_request_error','authentication_error','permission_error','rate_limit_error','server_error','requests','tokens'] as const;
const STRUCTURES=['error_object','missing_error_object','invalid_json','body_too_large','body_unreadable'] as const;
export type ProviderErrorDiagnostic={httpStatus:number;structure:typeof STRUCTURES[number];providerCode:string|null;providerType:string|null};
const member=(value:unknown,allowed:readonly string[])=>typeof value==='string'&&allowed.includes(value)?value:value===null||value===undefined?null:'unrecognized';
export function providerErrorFields(httpStatus:number,structure:ProviderErrorDiagnostic['structure'],raw?:unknown):ProviderErrorDiagnostic{
 const error=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw as Record<string,unknown>:{};
 return {httpStatus,structure,providerCode:member(error.code,ERROR_CODES),providerType:member(error.type,ERROR_TYPES)};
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
 return providerErrorFields(Number(v.httpStatus),v.structure as ProviderErrorDiagnostic['structure'],{code:v.providerCode,type:v.providerType});
}
