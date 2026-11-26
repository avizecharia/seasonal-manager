import {parseProviderError,safeProviderError} from './GroqProvider.diagnostic';
import {GroqProposalTransport,ProposalTransportError} from './GroqProposal.transport';
import {DEFAULT_MODEL} from './GroqAssistant.engine';
const secret='PRIVATE_SUBMITTED_TEXT_GENERATION_SECRET';
const body={model:DEFAULT_MODEL,messages:[]} as any;
it.each(['json_validate_failed','invalid_json_schema','context_length_exceeded'])('retains allowlisted code %s and type, no content',code=>{
 const out=parseProviderError(JSON.stringify({error:{code,type:'invalid_request_error',message:secret,failed_generation:secret,param:secret,private:secret},secret}),400);
 expect(out).toEqual({httpStatus:400,structure:'error_object',providerCode:code,providerType:'invalid_request_error',failedGeneration:{chars:secret.length,parsesAsJson:false,endsWithBrace:false}});expect(JSON.stringify(out)).not.toContain(secret);
});
it.each([{error:{code:secret,type:secret,message:secret}},{error:[secret]},null,[],{error:{code:{nested:secret},type:[secret]}}])('unknown fields and structures never escape %#',value=>{
 const out=parseProviderError(JSON.stringify(value),400);expect(JSON.stringify(out)).not.toContain(secret);expect(Object.keys(out).sort()).toEqual(['httpStatus','providerCode','providerType','structure'].sort());
});
it('bounds malformed/oversized bodies and rejects poisoned diagnostics',()=>{
 expect(parseProviderError(secret,400).structure).toBe('invalid_json');expect(parseProviderError(secret.repeat(2000),400).structure).toBe('body_too_large');expect(safeProviderError({httpStatus:400,structure:secret})).toBeNull();expect(JSON.stringify(safeProviderError({httpStatus:400,structure:'error_object',providerCode:secret,providerType:secret}))).not.toContain(secret);
});
it.each([400,401,403,429,500])('one failed HTTP %s preserves safe classification and does not decode/retry',async status=>{
 const decode=jest.fn(),fetcher=jest.fn().mockResolvedValue({ok:false,status,headers:{get:(key:string)=>key==='retry-after'?'2':null},body:new Response(JSON.stringify({error:{code:'json_validate_failed',type:'invalid_request_error',message:secret,failed_generation:secret}})).body,text:async()=>JSON.stringify({error:{code:'json_validate_failed',type:'invalid_request_error',message:secret,failed_generation:secret}})});
 const transport=new GroqProposalTransport(()=>secret,fetcher,()=>true,decode,true);let caught:any;try{await transport.call(body,new AbortController().signal);}catch(e){caught=e;}
 expect(caught).toBeInstanceOf(ProposalTransportError);expect(caught.providerError).toEqual({httpStatus:status,structure:'error_object',providerCode:'json_validate_failed',providerType:'invalid_request_error',...(caught.providerError.failedGeneration?{failedGeneration:{chars:expect.any(Number),parsesAsJson:expect.any(Boolean),endsWithBrace:expect.any(Boolean)}}:{})});expect(JSON.stringify(caught)).not.toContain(secret);expect(fetcher).toHaveBeenCalledTimes(1);expect(decode).not.toHaveBeenCalled();if(status===429)expect(caught.retryAfterMs).toBe(2000);
});
it.each(['oversize','unreadable','malformed'])('error body %s preserves original HTTP classification',async mode=>{
 const text=jest.fn(async()=>{if(mode==='unreadable')throw Error(secret);return secret;});const fetcher=jest.fn().mockResolvedValue({ok:false,status:400,headers:{get:()=>mode==='oversize'?'99999':null},body:mode==='unreadable'?new ReadableStream({start(c){c.error(Error(secret));}}):new Response(mode==='oversize'?secret.repeat(2000):secret).body,text});
 const transport=new GroqProposalTransport(()=>secret,fetcher,()=>true,undefined,true);let caught:any;try{await transport.call(body,new AbortController().signal);}catch(e){caught=e;}
 expect(caught.code).toBe('provider_failed');expect(caught.httpStatus).toBe(400);expect(caught.providerError.structure).toBe(mode==='oversize'?'body_too_large':mode==='unreadable'?'body_unreadable':'invalid_json');expect(JSON.stringify(caught)).not.toContain(secret);if(mode==='oversize')expect(text).not.toHaveBeenCalled();
});

describe('failed generation shape: numbers and booleans, never content',()=>{
 const wrap=(fg:unknown)=>parseProviderError(JSON.stringify({error:{code:'json_validate_failed',type:'invalid_request_error',message:secret,failed_generation:fg}}),400);
 it('reports truncated-looking, complete, and absent generations',()=>{
  expect(wrap('{"a":[{"k":"purchase.create","f":[{"p":"supplier","v":"'+secret).failedGeneration).toEqual({chars:expect.any(Number),parsesAsJson:false,endsWithBrace:false});
  expect(wrap('{"a":[],"c":"ok"}').failedGeneration).toEqual({chars:17,parsesAsJson:true,endsWithBrace:true});
  expect(wrap('{"a":[}\n').failedGeneration).toEqual({chars:8,parsesAsJson:false,endsWithBrace:true});
  expect(wrap(undefined).failedGeneration).toBeUndefined();expect(wrap({nested:secret}).failedGeneration).toBeUndefined();
 });
 it('never carries the text, even when parsing throws with the text in its message',()=>{
  for(const fg of [secret,'{"x":"'+secret,secret.repeat(100)]){const out=wrap(fg);expect(JSON.stringify(out)).not.toContain(secret);expect(Object.keys(out.failedGeneration??{}).sort()).toEqual(['chars','endsWithBrace','parsesAsJson']);}
  expect(wrap('x'.repeat(30000)).failedGeneration?.chars).toBeLessThanOrEqual(100000);
 });
 it('safeProviderError keeps only well-formed shape fields',()=>{
  const ok=safeProviderError({httpStatus:400,structure:'error_object',providerCode:'json_validate_failed',providerType:'invalid_request_error',failedGeneration:{chars:5,parsesAsJson:false,endsWithBrace:true,extra:secret}});
  expect(ok?.failedGeneration).toEqual({chars:5,parsesAsJson:false,endsWithBrace:true});expect(JSON.stringify(ok)).not.toContain(secret);
  expect(safeProviderError({httpStatus:400,structure:'error_object',failedGeneration:{chars:secret,parsesAsJson:1,endsWithBrace:true}})?.failedGeneration).toBeUndefined();
 });
 it('one failed HTTP 400 through the transport keeps the shape and does not retry',async()=>{
  const fetcher=jest.fn().mockResolvedValue({ok:false,status:400,headers:{get:()=>null},body:new Response(JSON.stringify({error:{code:'json_validate_failed',type:'invalid_request_error',failed_generation:'{"a":['+secret}})).body});
  const transport=new GroqProposalTransport(()=>secret,fetcher,()=>true,jest.fn(),true);let caught:any;try{await transport.call(body,new AbortController().signal);}catch(e){caught=e;}
  expect(caught).toBeInstanceOf(ProposalTransportError);expect(caught.providerError.failedGeneration).toEqual({chars:expect.any(Number),parsesAsJson:false,endsWithBrace:false});expect(JSON.stringify(caught.providerError)).not.toContain(secret);expect(fetcher).toHaveBeenCalledTimes(1);
 });
});
import {safeLogCode,safeLogKind,safeLogCount} from './GroqProvider.diagnostic';
describe('log-boundary guards',()=>{
 it('accept closed-union shapes and replace anything else',()=>{
  expect(safeLogCode('payment_paid_date')).toBe('payment_paid_date');expect(safeLogCode(secret)).toBe('invalid_code');expect(safeLogCode('a'.repeat(41))).toBe('invalid_code');expect(safeLogCode({x:1})).toBe('invalid_code');expect(safeLogCode('has space')).toBe('invalid_code');
  expect(safeLogKind('purchase.create')).toBe('purchase.create');expect(safeLogKind(secret)).toBe('invalid_kind');expect(safeLogKind('a.b.c')).toBe('invalid_kind');
  expect(safeLogCount(976)).toBe(976);for(const bad of [1.5,-1,NaN,Infinity,'5',null,undefined,2_000_001,secret])expect(safeLogCount(bad)).toBeNull();
 });
});
