/** Numeric provider accounting only. No message, reasoning or arbitrary keys. */
export interface ProviderTokenUsage{promptTokens:number;completionTokens:number;totalTokens:number}
export function providerTokenUsage(raw:unknown):ProviderTokenUsage|null{
 const u=(raw as {usage?:Record<string,unknown>}|null)?.usage;if(!u||typeof u!=='object')return null;
 const valid=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0&&n<=2_000_000;
 const p=u['prompt_tokens'],c=u['completion_tokens'],t=u['total_tokens'];
 return valid(p)&&valid(c)&&valid(t)&&t>0&&t===p+c?{promptTokens:p,completionTokens:c,totalTokens:t}:null;
}
