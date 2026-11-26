import {providerTokenUsage,ProviderTokenUsage} from './GroqProvider.usage';
import {parseProviderError,providerErrorFields,ProviderErrorDiagnostic,responseShape} from './GroqProvider.diagnostic';
import {
  ProposalDiagnosticError,
  ProposalFailureCode,
} from "./Assistant.proposal-diagnostics";
import { DEFAULT_MODEL, GROQ_URL } from "./GroqAssistant.engine";
import {
  parseProposalInterpretation,
  ProposalInterpretInput,
  ProposalInterpreter,
} from "./Assistant.proposal-interpretation";
import { ProposalContext } from "./Assistant.order-proposal";
import {
  ProposalInterpretRequest,
  ProposalInterpretTransport,
  StructuredProposalInterpreter,
} from "./Assistant.proposal-interpreter";
import { TokenLedger } from "./Assistant.ledger";
import type { ProposalFixtureRegistry } from "../Service/Proposal.fixture";

/** Fixed effort anchor includes failed attempt59. Never reset it with a new activation window. */
export const INTERPRET_EFFORT_SINCE = 1795081770318;
export const INTERPRET_FIXTURE_OWNER = 11;
export const INTERPRET_FIXTURE_ID = "f8026430-9d4d-4835-8bc8-390feea54fbb";
export function readProposalInterpretConfig(
  env: NodeJS.ProcessEnv = process.env,
) {
  const num = (v: string | undefined) =>
    v && /^\d+$/u.test(v) ? Number(v) : NaN;
  return {
    enabled:
      env["SITE_NAME"] === "seasonal-manager-dev" &&
      env["ASSISTANT_SAVE_ENV"] === "seasonal-manager-dev" &&
      env["ASSISTANT_INTERPRET_ENABLED"] === "1" &&
      env["ASSISTANT_INTERPRET_FREE_VERIFIED"] === "1" &&
      env["ASSISTANT_INTERPRET_ZDR_VERIFIED"] === "1" &&
      env["ASSISTANT_ENGINE_ENABLED"] !== "1" &&
      env["ASSISTANT_SAVE_ENABLED"] !== "1" &&
      env["ASSISTANT_INTERPRET_FIXTURE"] === env["ASSISTANT_SAVE_FIXTURE"] &&
      env["ASSISTANT_INTERPRET_FIXTURE"] === INTERPRET_FIXTURE_ID &&
      !!env["GROQ_API_KEY"],
    budgetSince: INTERPRET_EFFORT_SINCE,
    owner: num(env["ASSISTANT_INTERPRET_OWNER"]),
    since: num(env["ASSISTANT_INTERPRET_SINCE"]),
    until: num(env["ASSISTANT_INTERPRET_UNTIL"]),
    model: DEFAULT_MODEL,
  };
}
/** Independent chat-only window; it cannot enable the separate business save gate. */
export function proposalInterpretWindow(
  owner: number,
  env: NodeJS.ProcessEnv = process.env,
  now = Date.now(),
) {
  const c = readProposalInterpretConfig(env);
  return (
    c.enabled &&
    owner === INTERPRET_FIXTURE_OWNER &&
    c.owner === owner &&
    Number.isSafeInteger(c.since) &&
    Number.isSafeInteger(c.until) &&
    c.until > c.since &&
    c.until - c.since <= 1200000 &&
    now >= c.since &&
    now < c.until
  );
}
export class ProposalTransportError extends ProposalDiagnosticError {
  constructor(
    code: ProposalFailureCode,
    readonly retryAfterMs?: number,
    httpStatus?: number,
    readonly providerError?: ProviderErrorDiagnostic,
  ) {
    super(code, httpStatus);
  }
}
export type ProposalFetch = (
  url: string,
  init: RequestInit,
) => Promise<{
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  text?(): Promise<string>;
  body?: ReadableStream<Uint8Array> | null;
}>;
/** One streaming reader, actual-byte cap, no text() fallback or body storage. */
async function readProposalResponse(response:Awaited<ReturnType<ProposalFetch>>,signal:AbortSignal,allowed:()=>boolean):Promise<string>{
 if(!response.body)throw new ProposalTransportError('response_read_failed');
 const reader=response.body.getReader(),chunks:Uint8Array[]=[];let size=0,done=false,timer:ReturnType<typeof setTimeout>|undefined,abortListener:()=>void=()=>{};
 const interrupted=new Promise<never>((_,reject)=>{abortListener=()=>reject(new ProposalTransportError('transport_aborted'));signal.addEventListener('abort',abortListener,{once:true});timer=setTimeout(()=>reject(new ProposalTransportError('response_read_failed')),5000);});
 try{
  const declared=Number(response.headers.get('content-length'));if(Number.isFinite(declared)&&declared>32768)throw new ProposalTransportError('response_too_large');
  while(true){if(signal.aborted)throw new ProposalTransportError('transport_aborted');if(!allowed())throw new ProposalTransportError('transport_disabled');const next=await Promise.race([reader.read(),interrupted]);if(next.done){done=true;break;}if(!(next.value instanceof Uint8Array))throw new ProposalTransportError('response_read_failed');size+=next.value.byteLength;if(size>32768)throw new ProposalTransportError('response_too_large');chunks.push(next.value);}
  if(signal.aborted||!allowed())throw new ProposalTransportError('transport_disabled');
  return new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(Buffer.concat(chunks,size));
 }catch(e){if(e instanceof ProposalTransportError)throw e;throw new ProposalTransportError('response_read_failed');}
 finally{clearTimeout(timer);signal.removeEventListener('abort',abortListener);if(!done){let cancelTimer:ReturnType<typeof setTimeout>|undefined;await Promise.race([reader.cancel().catch(()=>{}),new Promise<void>(resolve=>{cancelTimer=setTimeout(resolve,250);})]);clearTimeout(cancelTimer);}try{reader.releaseLock();}catch{/* Pending hostile reader is cancelled; no accepted bytes escape. */}chunks.length=0;}
}
export function serializeGroqProposalRequest(body:ProposalInterpretRequest):string{return JSON.stringify({...body,reasoning_effort:'low',stream:false});}
/** Fixed endpoint/model, no redirects, tools, paid tier option, retries or provider-content logging. */
export class GroqProposalTransport implements ProposalInterpretTransport {
  constructor(
    private readonly key: () => string,
    private readonly doFetch: ProposalFetch = fetch,
    private readonly allowed: () => boolean = () => false,
    /** Strict decoder for the caller's candidate shape. Defaults to the order decoder, so order behavior is unchanged. */
    private readonly decode: (raw: unknown) => unknown | null = parseProposalInterpretation,
    private readonly captureProviderError = false,
    private readonly usageSink?:(usage:ProviderTokenUsage)=>void,
    private readonly exactModel: typeof DEFAULT_MODEL | 'qwen/qwen3.8-27b' = DEFAULT_MODEL,
  ) {}
  async call(
    body: ProposalInterpretRequest,
    signal: AbortSignal,
  ): Promise<unknown> {
    if (!this.allowed() || signal.aborted || body.model !== this.exactModel || ![DEFAULT_MODEL,'qwen/qwen3.8-27b'].includes(this.exactModel))
      throw new ProposalTransportError("transport_disabled");
    const key = this.key();
    if (!key) throw new ProposalTransportError("missing_key");
    const abort=new AbortController();
    const onAbort=()=>abort.abort();signal.addEventListener('abort',onAbort,{once:true});
    let deadline:ReturnType<typeof setTimeout>|undefined;
    const aborted=new Promise<never>((_,reject)=>{const fail=()=>reject(new ProposalTransportError('transport_aborted'));abort.signal.addEventListener('abort',fail,{once:true});});
    deadline=setTimeout(()=>abort.abort(),8000);
    let response:Awaited<ReturnType<ProposalFetch>>|undefined;
    let text='',readDiagnostic:ProviderErrorDiagnostic|undefined;
    try{
      const pending=this.doFetch(GROQ_URL,{method:'POST',redirect:'error',signal:abort.signal,headers:{authorization:'Bearer '+key,'content-type':'application/json'},body:serializeGroqProposalRequest(body)});
      // A fetch implementation that ignores abort may settle late. Cancel that
      // response too; it cannot reach decoding, accounting or a retained field.
      void pending.then(late=>{if(abort.signal.aborted)void late.body?.cancel().catch(()=>{});},()=>{});
      try{response=await Promise.race([pending,aborted]);}catch{throw new ProposalTransportError(abort.signal.aborted?'transport_aborted':'transport_failed');}
      if(!this.allowed()||signal.aborted){abort.abort();void response.body?.cancel().catch(()=>{});throw new ProposalTransportError('transport_disabled');}
      if(!response.ok&&!this.captureProviderError){void response.body?.cancel().catch(()=>{});}
      else try{text=await readProposalResponse(response,abort.signal,()=>this.allowed()&&!signal.aborted);}catch(e){
        if(response.ok||!(e instanceof ProposalTransportError)||!['response_too_large','response_read_failed'].includes(e.code))throw e;
        readDiagnostic=providerErrorFields(response.status,e.code==='response_too_large'?'body_too_large':'body_unreadable');
      }
      // No provider bytes, diagnostics or usage pass a revoked/aborted gate.
      if(!this.allowed()||signal.aborted||abort.signal.aborted)throw new ProposalTransportError('transport_disabled');
      if(!response.ok){
        const diagnostic=this.captureProviderError?readDiagnostic??parseProviderError(text,response.status):undefined;
        if(response.status===429){const seconds=Number(response.headers.get('retry-after'));throw new ProposalTransportError('provider_rate_limited',Number.isFinite(seconds)&&seconds>0?Math.min(600000,Math.max(1000,seconds*1000)):60000,429,diagnostic);}
        throw new ProposalTransportError(response.status===401||response.status===403?'provider_auth_failed':'provider_failed',undefined,response.status,diagnostic);
      }
    }finally{clearTimeout(deadline);signal.removeEventListener('abort',onAbort);abort.abort();}
    // Every unusable-but-HTTP-success exit below carries content-free derived facts (finish enum, lengths, booleans).
    const bad=(code:ProposalFailureCode,envelope?:unknown,bodyJson=true,contentParses:boolean|null=null)=>{const e=new ProposalTransportError(code);e.shape=responseShape(envelope,bodyJson,contentParses);return e;};
    let envelope: any;
    try {
      envelope = JSON.parse(text);
    } catch {
      throw bad("invalid_response",undefined,false);
    }
    if (
      !Array.isArray(envelope?.choices) ||
      envelope.choices.length !== 1 ||
      typeof envelope.choices[0]?.message?.content !== "string"
    )
      throw bad("invalid_response",envelope);
    if (envelope.choices[0].message.tool_calls?.length)
      throw bad("response_tool_calls",envelope);
    if (envelope.choices[0].finish_reason !== "stop")
      throw bad("response_incomplete",envelope);
    const usage=providerTokenUsage(envelope);if(usage){try{this.usageSink?.(usage);}catch{/* Accounting observer cannot change decoder/transport behavior. */}}
    let raw: unknown;
    try {
      raw = JSON.parse(envelope.choices[0].message.content);
    } catch {
      throw bad("invalid_candidate_json",envelope,true,false);
    }
    const parsed = this.decode(raw);
    if (!parsed) throw bad("invalid_candidate",envelope,true,true);
    return parsed;
  }
}
export function managedProposalInterpreter(
  ledger: TokenLedger,
  registry: ProposalFixtureRegistry,
  env: () => NodeJS.ProcessEnv = () => process.env,
  doFetch?: ProposalFetch,
): ProposalInterpreter {
  const allowed = () => proposalInterpretWindow(INTERPRET_FIXTURE_OWNER, env());
  const transport = new GroqProposalTransport(
    () => env()["GROQ_API_KEY"] ?? "",
    doFetch,
    allowed,
  );
  const core = new StructuredProposalInterpreter(
    ledger,
    transport,
    () => readProposalInterpretConfig(env()),
    (ctx) => ctx.ownerId === INTERPRET_FIXTURE_OWNER && allowed(),
  );
  return {
    enabled: (ctx: ProposalContext) =>
      registry.configured() && core.enabled(ctx),
    async interpret(input: ProposalInterpretInput) {
      if (!registry.configured() || !core.enabled(input.context))
        throw new ProposalDiagnosticError("interpretation_disabled");
      let fixture: Awaited<ReturnType<ProposalFixtureRegistry["find"]>>;
      try {
        fixture = await registry.find();
      } catch {
        throw new ProposalDiagnosticError("fixture_unavailable");
      }
      if (
        fixture.owner !== INTERPRET_FIXTURE_OWNER ||
        fixture.id !== INTERPRET_FIXTURE_ID ||
        fixture.binding.catalog.seasons.length !== 1 ||
        fixture.binding.catalog.seasons[0].name !== "עונת דמה 2026" ||
        fixture.binding.catalog.customers.length !== 1 ||
        fixture.binding.catalog.customers[0].name !== "לקוח דמה" ||
        fixture.binding.catalog.packs.length !== 2 ||
        !["ענב דמה", "מוצר דמה אפס"].every(
          (name) =>
            fixture.binding.catalog.packs.filter(
              (p) =>
                p.product === name &&
                p.supplier === "ספק דמה" &&
                p.grade === "רגיל" &&
                p.unitsPerCarton === 10,
            ).length === 1,
        ) ||
        fixture.id !== env()["ASSISTANT_INTERPRET_FIXTURE"] ||
        JSON.stringify(input.catalog) !==
          JSON.stringify(fixture.binding.catalog)
      )
        throw new ProposalDiagnosticError("interpretation_fixture_mismatch");
      await registry.assertExclusive(fixture);
      return core.interpret(input);
    },
  };
  }
