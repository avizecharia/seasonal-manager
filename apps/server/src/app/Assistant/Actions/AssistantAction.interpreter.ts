import {Logger} from '@nestjs/common';
import {existingReferenceRecovery} from './AssistantAction.existing-reference-recovery';
import type {ActionResolverReads} from './AssistantAction.resolver';
import {mechanicalActionModelRequest,parseMechanicalActionModelCandidates,mechanicalActionWireDiagnostic,MECHANICAL_PROMPT_TOKEN_CAP,rememberActionAnswer,actionAnswerOf} from './AssistantAction.mechanical-wire';
import {createHash} from 'crypto';
import {SingleDiagnosticReservation,SINGLE_DIAGNOSTIC_ID,SINGLE_DIAGNOSTIC_TOKENS,SINGLE_DIAGNOSTIC_WINDOW_MS,SINGLE_DIAGNOSTIC_PAYLOAD_SHA256,SINGLE_DIAGNOSTIC_REQUEST_SHA256} from '../Helpers/Assistant.single-diagnostic';
import {strictActionModelRequest,parseStrictActionModelCandidates,strictActionWireDiagnostic} from './AssistantAction.strict-wire';
import {serializeGroqProposalRequest} from '../Helpers/GroqProposal.transport';
import {FINAL18_CAMPAIGN,FINAL18_MAX_CALLS,FINAL18_WINDOW_MS,FINAL18_ROSTER,Final18Reservation,payloadSha256} from '../Helpers/Assistant.final18-v11-qa';
import type {CallCap} from '../Helpers/Assistant.ledger';
import type {ProviderTokenUsage} from '../Helpers/GroqProvider.usage';
import {safeLogCode,safeLogKind,safeLogCount,safeDecoderDiagnostic} from '../Helpers/GroqProvider.diagnostic';
import {DAY_MS} from '../Helpers/Assistant.ledger';
import type { TokenLedger } from '../Helpers/Assistant.ledger';
import { MAX_COMPLETION_TOKENS, PROMPT_TOKEN_CAP, QA_MAX_WINDOW_MS, promptTokenBound } from '../Helpers/GroqAssistant.engine';
import { GroqProposalTransport, INTERPRET_EFFORT_SINCE, ProposalFetch } from '../Helpers/GroqProposal.transport';
import { ProposalDiagnosticError } from '../Helpers/Assistant.proposal-diagnostics';
import { ActionModelEnvelope, parseActionModelCandidates, ActionCandidateDiagnostic, ActionClarificationCode } from './AssistantAction.candidate';

/** Supplied only by server-side managed campaign validation, never by request
 * input or a provider response. This module creates no activation path. A new
 * general-action campaign cannot borrow supplier/purchase campaign permission. */
export interface ManagedActionScope {
  enabled: boolean;
  qaAllowance?:Final18Reservation;
  diagnosticAllowance?:SingleDiagnosticReservation;
  site: string;
  campaign: 'general_action_candidates';
  freeVerified: boolean;
  zdrVerified: boolean;
  ownerId: number;
  since: number;
  until: number;
  budgetSince: number;
  maxCalls: number;
  conversations: readonly number[];
  /** Entire serialized user payloads are registered, not a caller-asserted subset
   * of evidence. This closes the evidence-omission hole in a generic payload. */
  syntheticPayloads: readonly string[];
}
export type ModelClarificationDiagnostic={stage:'model_asserted_clarification';reason:'missing'|'ambiguous'|'unsupported';reasonCode:ActionClarificationCode|'not_provided'};
export interface ManagedActionInput { ownerId: number; conversationId: number; text: string }
export const GENERAL_ACTION_QUALIFICATION_ID='general_action_synthetic_v16_20261201';
export const GENERAL_ACTION_QUALIFICATION_CAP=100;
const OTHER_GATES = [
  'ASSISTANT_ENGINE_ENABLED', 'ASSISTANT_PROPOSAL_ENABLED', 'ASSISTANT_SAVE_ENABLED',
  'ASSISTANT_CUSTOMER_SAVE_ENABLED', 'ASSISTANT_CUSTOMER_SAVE_LOCAL',
  'ASSISTANT_INTERPRET_ENABLED', 'ASSISTANT_CUSTOMER_INTERPRET_ENABLED',
  'ASSISTANT_SUPPLIER_INTERPRET_ENABLED', 'ASSISTANT_PURCHASE_INTERPRET_ENABLED',
];
const payload = (input: ManagedActionInput) => JSON.stringify({ message: input.text });

/** Candidate-only, fixed endpoint/model, zero retries. Default-off. No catalog,
 * history, secrets, action save gate, or arbitrary network destination exists. */
export class ManagedActionCandidateInterpreter {
  constructor(
    private readonly ledger: TokenLedger,
    private readonly scope: (input?:ManagedActionInput) => ManagedActionScope | null = () => null,
    private readonly key: () => string = () => '',
    private readonly env: () => NodeJS.ProcessEnv = () => process.env,
    private readonly doFetch?: ProposalFetch,
    private readonly now: () => number = Date.now,
    private readonly timeoutMs = 9000,
    private readonly invalidDiagnostic?:(diagnostic:ActionCandidateDiagnostic)=>void,
    private readonly clarificationDiagnostic?:(diagnostic:ModelClarificationDiagnostic)=>void,
  ) {}
  protected config(input: ManagedActionInput): ManagedActionScope | null {
    const c = this.scope(input), now = this.now();
    const diagnostic=!!c?.diagnosticAllowance&&this.env().ASSISTANT_SINGLE_DIAGNOSTIC_ENABLED==='1'&&this.env().ASSISTANT_FINAL18_QA_ENABLED==='1'&&this.env().ASSISTANT_REAL_ACTIONS_ENABLED!=='1'&&c.diagnosticAllowance.ownerId===11&&c.diagnosticAllowance.ownerId===input.ownerId&&c.diagnosticAllowance.conversationId===input.conversationId&&c.diagnosticAllowance.payloadSha256===SINGLE_DIAGNOSTIC_PAYLOAD_SHA256&&payloadSha256(input.text)===SINGLE_DIAGNOSTIC_PAYLOAD_SHA256;
    const qa=!!c?.qaAllowance&&this.env().ASSISTANT_FINAL18_QA_ENABLED==='1'&&c.qaAllowance.ownerId===11&&c.qaAllowance.ownerId===input.ownerId&&c.qaAllowance.conversationId===input.conversationId&&c.qaAllowance.payloadSha256===payloadSha256(input.text)&&FINAL18_ROSTER.some(e=>e.payloadSha256===c.qaAllowance!.payloadSha256);
    if (!c || !c.enabled || c.site !== 'seasonal-manager-dev' || this.env()['SITE_NAME'] !== 'seasonal-manager-dev' ||
        c.campaign !== 'general_action_candidates' || !c.freeVerified || !c.zdrVerified ||
        c.ownerId !== input.ownerId ||
        !Number.isSafeInteger(c.since) || !Number.isSafeInteger(c.until) ||
        c.until <= c.since || c.until - c.since > (diagnostic?SINGLE_DIAGNOSTIC_WINDOW_MS:qa?FINAL18_WINDOW_MS:QA_MAX_WINDOW_MS) || now < c.since || now >= c.until ||
        !Number.isSafeInteger(c.budgetSince) || c.budgetSince < 0 || c.budgetSince > INTERPRET_EFFORT_SINCE || c.budgetSince > c.since ||
        !Number.isSafeInteger(c.maxCalls) || c.maxCalls < 1 || c.maxCalls > (diagnostic?1:qa?FINAL18_MAX_CALLS:GENERAL_ACTION_QUALIFICATION_CAP)||!!c.qaAllowance&&!qa||!!c.diagnosticAllowance&&!diagnostic||!!c.diagnosticAllowance&&!!c.qaAllowance ||
        c.conversations.length > 20 || !c.conversations.includes(input.conversationId) ||
        c.syntheticPayloads.length > 100 || !c.syntheticPayloads.includes(payload(input)) ||
        OTHER_GATES.some(g => this.env()[g] === '1')) return null;
    return c;
  }
  protected callCap(c:ManagedActionScope):CallCap{return c.diagnosticAllowance?{sinceMs:c.since,maxCalls:1,campaignId:SINGLE_DIAGNOSTIC_ID,diagnostic:c.diagnosticAllowance}:c.qaAllowance?{sinceMs:c.since,maxCalls:FINAL18_MAX_CALLS,campaignId:FINAL18_CAMPAIGN,qa:c.qaAllowance}:{sinceMs:c.budgetSince,maxCalls:c.maxCalls,campaignId:GENERAL_ACTION_QUALIFICATION_ID};}
  /** No-op in production. QA overrides inspect the exact immutable serialized
   * body before any ledger reservation. This is not a content logger. */
  protected async beforeAdmission(_serializedBody:string):Promise<void>{}
  protected modelRequest(text:string,legacyDiagnostic:boolean,_input?:ManagedActionInput){return legacyDiagnostic?strictActionModelRequest(text):mechanicalActionModelRequest(text);}
  protected exactTransportModel(_input?:ManagedActionInput): 'openai/gpt-oss-120b'|'qwen/qwen3.8-27b'{return 'openai/gpt-oss-120b';}
  protected async validateLiveGrant(_input:ManagedActionInput):Promise<void>{}
  async prepare(_input:ManagedActionInput):Promise<void>{}
  enabled(input: ManagedActionInput): boolean { return this.config(input) !== null; }
  async interpret(input: ManagedActionInput): Promise<ActionModelEnvelope> {
    if (!input.text?.trim() || input.text.length > 800) throw new ProposalDiagnosticError('invalid_message');
    const c = this.config(input);
    if (!c) throw new ProposalDiagnosticError('interpretation_disabled');
    const legacyDiagnostic=!!c.diagnosticAllowance;
    const request = this.modelRequest(input.text,legacyDiagnostic,input);
    const exactModel=this.exactTransportModel(input);
    if(request.model!==exactModel)throw new ProposalDiagnosticError('interpretation_disabled');
    const bound = promptTokenBound([...request.messages,{role:'system' as const,content:JSON.stringify(request.response_format)}]);
    if (bound > (legacyDiagnostic?PROMPT_TOKEN_CAP:MECHANICAL_PROMPT_TOKEN_CAP)) throw new ProposalDiagnosticError('prompt_limit');
    const scopeSnapshot = JSON.stringify(c);
    const exactReservation=bound+MAX_COMPLETION_TOKENS;
    const qaEntry=c.qaAllowance?FINAL18_ROSTER.find(e=>e.payloadSha256===c.qaAllowance!.payloadSha256):undefined;
    const reservationTokens=c.diagnosticAllowance?SINGLE_DIAGNOSTIC_TOKENS:qaEntry?.tokens??exactReservation;
    if(reservationTokens<exactReservation)throw new ProposalDiagnosticError('prompt_limit');
    const serializedRequest=serializeGroqProposalRequest(request);
    if(c.diagnosticAllowance&&createHash('sha256').update(serializedRequest).digest('hex')!==SINGLE_DIAGNOSTIC_REQUEST_SHA256)throw new ProposalDiagnosticError('interpretation_disabled');
    await this.beforeAdmission(serializedRequest);
    const reserved = await this.ledger.reserve(reservationTokens, this.now(), this.callCap(c));
    if (!reserved.ok) throw new ProposalDiagnosticError('interpretation_rate_limited');
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let measured:ProviderTokenUsage|undefined,overshootRecorded=false;
    const stopOvershoot=async()=>{
      const charge=Math.max(reservationTokens,measured!.totalTokens),until=this.now()+DAY_MS;
      if(this.ledger.overshoot)await this.ledger.overshoot(reserved.id,charge,until);
      else{await this.ledger.block(reserved.id,until);await this.ledger.settle(reserved.id,charge);}
      overshootRecorded=true;
    };
    const overshot=()=>!!measured&&(measured.totalTokens>reservationTokens||measured.completionTokens>MAX_COMPLETION_TOKENS);
    const allowed = () => {
      const current = this.config(input);
      // Gate/campaign mutation during a request cannot silently widen authority.
      return !!current && JSON.stringify(current) === scopeSnapshot && this.exactTransportModel(input)===exactModel && serializeGroqProposalRequest(this.modelRequest(input.text,legacyDiagnostic,input))===serializedRequest;
    };
    try {
      await this.validateLiveGrant(input);
      if (!allowed()) throw new ProposalDiagnosticError('interpretation_disabled');
      const transport = new GroqProposalTransport(this.key, this.doFetch, allowed,raw=>{const parsed=legacyDiagnostic?parseStrictActionModelCandidates(raw):parseMechanicalActionModelCandidates(raw);if(!parsed){const diagnostic=legacyDiagnostic?strictActionWireDiagnostic(raw):mechanicalActionWireDiagnostic(raw);if(diagnostic){try{const d=safeDecoderDiagnostic(diagnostic);if(d)Logger.warn({event:'assistant_model_invalid',...d},'AssistantActions');}catch{/* logging cannot change the fail-closed outcome */}try{this.invalidDiagnostic?.(diagnostic);}catch{ /* diagnostic must not change fail-closed outcome */ }}}return parsed;},true,usage=>{measured=usage;},exactModel);
      const raw = await Promise.race([
        transport.call(request, abort.signal),
        new Promise<never>((_, reject) => { timer = setTimeout(() => { abort.abort(); reject(new ProposalDiagnosticError('interpretation_timeout')); }, this.timeoutMs); }),
      ]);
      await this.validateLiveGrant(input);
      if (!allowed()) throw new ProposalDiagnosticError('interpretation_disabled');
      const candidate = parseActionModelCandidates(raw);
      if (!candidate) throw new ProposalDiagnosticError('invalid_interpretation');
      const modelAnswer=actionAnswerOf(raw as object);if(modelAnswer&&candidate.outcome==='clarify')rememberActionAnswer(candidate,modelAnswer);
      if(overshot()){await stopOvershoot();throw new ProposalDiagnosticError('provider_usage_overshoot');}
      await this.ledger.settle(reserved.id, measured?.totalTokens??reservationTokens);
      try{const u=measured;Logger.warn({event:'assistant_model_result',outcome:candidate.outcome==='clarify'?'clarify':'propose',reason:candidate.outcome==='clarify'?safeLogCode(candidate.reason):null,reasonCode:candidate.outcome==='clarify'?safeLogCode(candidate.reasonCode??'not_provided'):null,kinds:candidate.outcome==='propose'?candidate.candidates.map(c=>safeLogKind(c.kind)):[],promptTokens:safeLogCount(u?.promptTokens),completionTokens:safeLogCount(u?.completionTokens),totalTokens:safeLogCount(u?.totalTokens)},'AssistantActions');}catch{/* Observability cannot alter safe interpretation. */}
      if(candidate.outcome==='clarify'){
        try{this.clarificationDiagnostic?.({stage:'model_asserted_clarification',reason:candidate.reason,reasonCode:candidate.reasonCode??'not_provided'});}catch{/* Observability cannot alter safe interpretation. */}
      }
      return candidate;
    } catch (error) {
      if(overshot()&&!overshootRecorded)await stopOvershoot();
      if(overshootRecorded){const o=new ProposalDiagnosticError('provider_usage_overshoot');if(measured)o.usage={promptTokens:safeLogCount(measured.promptTokens),completionTokens:safeLogCount(measured.completionTokens),totalTokens:safeLogCount(measured.totalTokens)};throw o;}
      // Provider usage seen before the failure rides on the error (guarded numbers only); the ledger still keeps the FULL reservation below.
      if(error instanceof ProposalDiagnosticError&&measured)error.usage={promptTokens:safeLogCount(measured.promptTokens),completionTokens:safeLogCount(measured.completionTokens),totalTokens:safeLogCount(measured.totalTokens)};
      const limited = error as { code?: string; retryAfterMs?: number };
      if (limited.code === 'provider_rate_limited' && Number.isFinite(limited.retryAfterMs))
        await this.ledger.block(reserved.id, this.now() + Math.min(600000, Math.max(1000, limited.retryAfterMs!)));
      else await this.ledger.fail(reserved.id);
      throw error;
    } finally { if (timer) clearTimeout(timer); }
  }
}

import type { AssistantAction } from './AssistantAction.contract';
import { ActionCandidate, resolveActionCandidates } from './AssistantAction.candidate';
export interface ActionChatContext {
  currentSeasonId?: number; ownerId: number; conversationId: number;
  previousActions: readonly AssistantAction[]; pendingText?: string;
  /** Earlier server-resolved actions in THIS envelope, never model-provided. */
  recoveredReferences?: readonly import('./AssistantAction.existing-reference-recovery').RecoveredReferenceBinding[];
  resolvedActions?: readonly AssistantAction[];
}
export type ServerActionCandidateResolver = (candidate: Readonly<ActionCandidate>, userText: string, context: Readonly<ActionChatContext>) => Promise<AssistantAction[] | null>;
export interface ActionChatTurn {
  status: 'recognized' | 'clarification' | 'unsupported' | 'cancelled' | 'unchanged';
  reply: string; actions?: AssistantAction[]; pendingText?: string;
}
/** Fits the core parser slot. The resolver is mandatory trusted server code,
 * never a model-selected callback. This hook only proposes; review/confirmation
 * and writes stay in the controller's existing flow. No implicit fallback from
 * a disabled model to a claim that the model understood the request. */
export class ManagedActionChatBridge {
  constructor(private readonly interpreter: ManagedActionCandidateInterpreter, private readonly resolver: ServerActionCandidateResolver, private readonly recoveryReads?: ActionResolverReads, private readonly resolutionDiagnostic?: (code: import('./AssistantAction.candidate').ActionResolutionRejectionCode, detail?: import('./AssistantAction.candidate').ActionRejectionDetail) => void) {}
  async interpret(text: string, currentSeasonId: number | undefined, ownerId: number, conversationId: number, previousActions: AssistantAction[] = [], pendingText?: string): Promise<ActionChatTurn> {
    const input = { ownerId, conversationId, text };
    if (!this.interpreter.enabled(input)) return { status: 'unsupported', reply: 'פענוח AI לפעולות כלליות אינו פעיל כרגע.' };
    const raw = await this.interpreter.interpret(input);
    if(raw.outcome==='clarify'){const modelAnswer=actionAnswerOf(raw);return {status:'clarification',reply:modelAnswer?'לא הוכנה פעולה ולא נשמר דבר. '+modelAnswer:actionClarificationReply('model',raw.reason),pendingText:text};}
    const context: ActionChatContext = { currentSeasonId, ownerId, conversationId, previousActions, pendingText };
    const resolveEnvelope=async (envelope:unknown,recoveredReferences?:ActionChatContext['recoveredReferences'])=>{
    const accumulated: AssistantAction[] = [];
    let index = 0;
    return resolveActionCandidates(envelope, text, async (candidate, source) => {
      const resolved = await this.resolver(candidate, source, { ...context, recoveredReferences, resolvedActions: [...accumulated] });
      if (!resolved) return null;
      const named = resolved.map(action => action.kind.endsWith('.create') && !action.ref ? { ...action, ref: `candidate_${index++}` } : action);
      accumulated.push(...named);
      return named;
    }, this.resolutionDiagnostic);
    };
    let resolution=await resolveEnvelope(raw);
    if(!resolution.actions&&this.recoveryReads){
      const recovered=await existingReferenceRecovery(raw,text,context,this.recoveryReads);
      if(recovered){
        resolution=await resolveEnvelope(recovered.envelope,recovered.bindings);
        if(resolution.actions)Logger.warn({event:'assistant_existing_reference_recovery',modelOutcome:'rejected_extra_creates',serverOutcome:'validated_recovery',removedCount:recovered.removedCount},'AssistantActions');
      }
    }
    if (!resolution.actions) return { status: 'clarification', reply: actionClarificationReply('domain',resolution.clarification??'ambiguous'), pendingText: text };
    return { status: 'recognized', reply: 'הפעולות הוכנו להצגה ולאישור. עדיין לא נשמר דבר.', actions: resolution.actions };
  }
}

/** Static categories only. Never parrot model prose or invent a missing slot.
 * Complete restatement respects the new-message-only disclosure boundary. */
export function actionClarificationReply(origin:'model'|'domain',reason:'missing'|'ambiguous'|'unsupported'):string{
 const category={missing:'המודל ציין שחסר מידע, אך לא נקבע כאן איזה פרט חסר.',ambiguous:'המודל ציין אי-בהירות, אך לא נקבע כאן איזה פרט אינו חד-משמעי.',unsupported:'המודל ציין שחלק מהבקשה אינו נתמך.'};
 const domain={missing:'חסרים פרטים שנדרשים לבדיקת הפעולות בנתוני החשבון.',ambiguous:'בדיקות השרת לא אפשרו לאמת התאמה יחידה ובטוחה לכל הפעולות.',unsupported:'לא ניתן היה לאמת את כל חלקי הבקשה כקבוצת פעולות נתמכת.'};
 const partyHint=origin==='domain'&&reason==='ambiguous'?' אם בבקשה יש שם לקוח או ספק, כתבו אותו עם מילת התפקיד, למשל: מלקוח דנה כהן, או לספק אבי לוי. אפשר גם לכתוב את השם במרכאות (מ"דנה כהן").':'';
 return (origin==='model'?'המודל לא הציע פעולות. '+category[reason]:domain[reason])+' לא הוכנה אף פעולה ולא נשמר שינוי עסקי. יש לשלוח מחדש את הבקשה המלאה, עם כל השמות, הפרטים והפעולות שצריכים להתבצע יחד.'+partyHint+' רק ההודעה החדשה תישלח למודל, בלי ההודעות הקודמות.';
}
