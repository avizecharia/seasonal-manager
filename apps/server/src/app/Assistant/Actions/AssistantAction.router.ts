import {malformedActionReply} from './AssistantAction.malformed-reply';
import {wholeLocalPayment} from './AssistantAction.local-payment';
import {localCatalogCandidate} from './AssistantAction.local-candidate';
import {resolveActionCandidates,safeRejectionDetail} from './AssistantAction.candidate';
import type {ServerActionCandidateResolver} from './AssistantAction.interpreter';
import type {ActionResolverReads} from './AssistantAction.resolver';
import {Logger} from '@nestjs/common';
import {ProposalTransportError} from '../Helpers/GroqProposal.transport';
import {safeProviderError,safeLogCode,safeLogCount,safeResponseShape} from '../Helpers/GroqProvider.diagnostic';
import { ProposalDiagnosticError } from '../Helpers/Assistant.proposal-diagnostics';
import { DataSource } from 'typeorm';
import { AssistantActionParser } from './AssistantAction.parser';
import { ManagedActionCandidateInterpreter, ManagedActionChatBridge } from './AssistantAction.interpreter';
import { AssistantActionResolver, createTypeOrmActionResolverReads } from './AssistantAction.resolver';
import { BusinessActionCandidateResolver, PAYMENT_PARTY_SUBS } from './AssistantAction.business-resolver';
import type { AssistantAction } from './AssistantAction.contract';
/** No scope/key is provisioned here. Server-owned qualification must supply a separate
 * interpreter through DI; request bodies and environment flags cannot arm this slot. */
export const MANAGED_ACTION_INTERPRETER = 'MANAGED_ACTION_INTERPRETER';
const GREET_HELP='שלום! כאן אפשר לבקש פעולות בנתוני העסק, ואני מכין אותן לאישור שלך לפני שמירה. למשל: צור לקוח בשם דנה כהן, הוסף ספק בשם ישראל, או רשום תשלום של 200 שקל במזומן מלקוח דנה כהן. כתוב מה לעשות ועל מי, ואני אבדוק.';
const ACTION_HINT=/לקוח|ספק|מוצר|עונה|הזמנ|רכיש|מכיר|מכרתי|קניתי|תשלום|שילמ|שולם|חוב|צק|שיק|צ׳ק|מזומן|ביט|העברה|קרטונ|ארגז|יחיד|שקל|₪|[0-9]|הוסי|תוסיף|צור|תיצור|ליצור|מחק|עדכ|שנה|בטל|שחזר|סגור|פתח|הפעל|רשום|תרשום|מלאי|יתרה|כמה|סיכום|מחיר|הצג|תראה|רווח|כסף|create|add|delete|update|pay|order|customer|supplier|product|season/i;
const GREETING=/^(?:היי|הי|שלום|אהלן|הלו|בוקר טוב|ערב טוב|צהריים טובים|מה נשמע|מה שלומך|hello|hi|hey)(?=$|[\s!.,?])/iu;
const THANKS=/^(?:תודה|תודה רבה|מעולה|סבבה|אחלה|יופי|ביי|להתראות|thanks|thank you|bye)(?=$|[\s!.,?])/iu;
const CAPABILITIES=/(?:מה\s+(?:אתה|את)?\s*(?:יכול|יכולה|יודע|עושה)|מה\s+אפשר|עזרה|help)/iu;
const CONFIRM_Q=/(?:מה|למה|איך)\s.*(?:אישור|לאשר|מאשר|כרטיס)/u;
const CAN_DO='אפשר לבקש ממני פעולות בנתוני העסק: ליצור לקוח, ספק או מוצר, לרשום תשלום, לעדכן פרטים, למחוק או לשחזר, לסגור עונה ועוד. כל בקשה מוצגת קודם בכרטיס בדיקה, ורק אחרי שתלחץ "מאשר את כל השינויים" היא נשמרת. למשל: צור לקוח בשם דנה כהן.';
const HOW_TO=(t:string)=>/תשלום|שילמ|שולם/u.test(t)?'תשלום: כתוב למשל "רשום תשלום של 200 שקל במזומן מלקוח דנה כהן". יוצג כרטיס בדיקה, ורק אחרי "מאשר את כל השינויים" זה נשמר.'
 :/מחק|למחוק|מחיקה|להסיר|הסרה/u.test(t)?'מחיקה: כתוב למשל "מחק את הלקוח דנה כהן". יוצג כרטיס בדיקה, ורק אחרי "מאשר את כל השינויים" זה נשמר.'
 :/עדכ|לשנות|שינוי|עריכ|לערוך/u.test(t)?'עדכון: כתוב למשל "עדכן את הטלפון של הלקוח דנה כהן ל-0501234567". יוצג כרטיס בדיקה לפני שמירה.'
 :/ספק/u.test(t)?'ספק חדש: כתוב למשל "צור ספק חדש בשם ישראל". אפשר להוסיף טלפון או מייל באותה הודעה.'
 :/לקוח/u.test(t)?'לקוח חדש: כתוב למשל "צור לקוח בשם דנה כהן". אפשר להוסיף טלפון או מייל באותה הודעה.'
 :CAN_DO;
/** Local, model-free answers for small talk and how-to questions: no data is read and no provider is called. Returns null when the text should go on to normal interpretation. */
export function localGeneralReply(text:string):string|null{
 const t=text.trim(),noAction=!ACTION_HINT.test(t);
 if(CAPABILITIES.test(t))return CAN_DO;
 if(/^איך\s/u.test(t))return HOW_TO(t);
 if(CONFIRM_Q.test(t))return 'לפני כל שמירה יוצג כרטיס עם כל מה שישתנה. שום דבר לא נשמר עד שתלחץ "מאשר את כל השינויים", ואפשר ללחוץ "לא מאשר" כדי לבטל.';
 if(noAction&&THANKS.test(t))return 'בכיף! אם צריך משהו נוסף, כתוב לי מה לעשות ועל מי.';
 if(noAction&&GREETING.test(t))return GREET_HELP;
 if(noAction)return 'כאן אני מטפל בפעולות בנתוני העסק ולא עונה על שאלות כלליות. '+CAN_DO;
 return null;
}
export class AssistantActionRouter {
    private readonly local: AssistantActionParser;
    private readonly bridge: ManagedActionChatBridge;
    private readonly resolve:ServerActionCandidateResolver;
    private readonly reads:ActionResolverReads;
    private businessResolutionDiagnostic?: (code:import('./AssistantAction.business-resolver').BusinessResolutionRejectionCode,sub?:import('./AssistantAction.business-resolver').PaymentPartySub)=>void;
    constructor(ds: DataSource, private readonly managed: ManagedActionCandidateInterpreter) {
        this.local = new AssistantActionParser(ds);
        this.reads=createTypeOrmActionResolverReads(ds);
        const catalog = new AssistantActionResolver(this.reads);
        const business = new BusinessActionCandidateResolver(ds,(code,sub)=>{try{const safeSub=sub&&(PAYMENT_PARTY_SUBS as readonly string[]).includes(sub)?sub:undefined;Logger.warn({event:'assistant_business_rejection',code:safeLogCode(code),...(safeSub?{sub:safeSub}:{})},'AssistantActions');}catch{/* logging must never skip the diagnostic callback */}this.businessResolutionDiagnostic?.(code,sub);});
        this.resolve=async (candidate, text, context) => {
            if (/^(customer|supplier|product)\./.test(candidate.kind))
                return catalog.resolve(candidate, text, context);
            return business.resolve(candidate, text, context);
        };
        this.bridge = new ManagedActionChatBridge(managed,this.resolve,this.reads,(code,detail)=>{try{const d=safeRejectionDetail(detail);Logger.warn({event:'assistant_resolution_rejection',code:safeLogCode(code),...(d?{sub:d.sub,...(d.path?{path:d.path}:{})}:{})},'AssistantActions');}catch{/* never let logging alter the flow */}});
    }
    async interpret(text: string, season: number | undefined, owner: number, conversation: number, previous: AssistantAction[] = [], pending?: string) {
        // A short correction can be resolved against the server's pending proposal
        // without disclosing it to a provider or inventing an ID. Cancellation and
        // typed confirmations are always local, and still require the separate button.
        if (previous.length) {
            const contextual = await this.local.interpretFollowUp(text, season, owner, previous);
            if (contextual && ['recognized', 'clarification', 'unchanged', 'cancelled'].includes(contextual.status ?? '') && contextual.actions !== undefined)
                return { ...contextual, transport: 'none' as const };
        }
        // Small talk or a question with no action wording never needs the model: answer locally, with examples, and spare the shared rate limit.
        const faq=previous.length||pending||text.length>120?null:localGeneralReply(text);
        if(faq)return {status:'clarification' as const,reply:faq,transport:'none' as const};
        await this.managed.prepare({text,ownerId:owner,conversationId:conversation});
        // Choose before interpretation. Missing/ambiguous managed output never falls through
        // to another parser that could execute only an understood subset.
        if (this.managed.enabled({ text, ownerId: owner, conversationId: conversation })) {
            try {
                return { ...await this.bridge.interpret(text, season, owner, conversation, previous, pending), transport: 'external_live' as const };
            }
            catch (e) {
                // One static failure line per failed model exit, whatever the code, from the exit that actually ended the call.
                const failure=(code:string,extra:Record<string,unknown>={})=>{try{Logger.warn({event:'assistant_interpretation_failed',code:safeLogCode(code),...extra},'AssistantActions');}catch{/* logging cannot alter the reply */}};
                if (!(e instanceof ProposalDiagnosticError)){
                    failure('unexpected');
                    throw e;
                }
                const u=e.usage as Record<string,unknown>|undefined,shape=safeResponseShape(e.shape);
                failure(e.code,{...(e.httpStatus!==undefined?{httpStatus:safeLogCount(e.httpStatus)}:{}),...(u&&typeof u==='object'?{promptTokens:safeLogCount(u.promptTokens),completionTokens:safeLogCount(u.completionTokens),totalTokens:safeLogCount(u.totalTokens)}:{}),...(shape?{responseShape:shape}:{})});
                const diagnostic=e instanceof ProposalTransportError?safeProviderError(e.providerError):null;
                if(diagnostic)Logger.warn({event:'assistant_provider_error',...diagnostic},'AssistantActions');
                if (e.code === 'prompt_limit' || (e.code === 'invalid_message' && text.length > 800))
                    return { status: 'clarification' as const, reply: 'הבקשה ארוכה מדי לבדיקה. היא לא נשלחה ל-AI ולא נשמר שינוי עסקי. יש לקצר את הניסוח בלי להשמיט פרטים או פעולות שצריכים להתבצע יחד, ולשלוח מחדש.', transport: 'none' as const };
                const malformed=malformedActionReply(e);
                if(malformed)return malformed;
                return { status: 'clarification' as const, reply: 'פענוח המודל לא הושלם. לא נשמר דבר. אפשר לנסות מאוחר יותר.', transport: 'external_live' as const };
            }
        }
        const out=await this.local.interpret(text,season,owner,conversation,previous,pending);
        if(out.status!=='recognized'||!out.actions?.length)return {...out,transport:'none' as const};
        // Pending concatenation and deterministic parsing are not an exception
        // to the managed consumption boundary. Reconstruct only supported
        // catalog candidates and validate against CURRENT text alone.
        if(await wholeLocalPayment(pending?pending.trim()+' '+text:text,out.actions,owner,season,this.reads))return {...out,transport:'none' as const};
        const candidates=await localCatalogCandidate(out.actions,text,owner,this.reads),accumulated:AssistantAction[]=[];
        const checked=candidates?await resolveActionCandidates({outcome:'propose',candidates},text,async(c,source)=>{const resolved=await this.resolve(c,source,{currentSeasonId:season,ownerId:owner,conversationId:conversation,previousActions:[],resolvedActions:[...accumulated]});if(!resolved)return null;const named=resolved.map(action=>action.kind.endsWith('.create')&&!action.ref?{...action,ref:'local_checked_'+accumulated.length}:action);accumulated.push(...named);return named;}):null;
        if(!checked?.actions?.length)return {status:'clarification' as const,reply:'הפענוח המקומי לא הצליח לאמת את כל הבקשה ולכן לא נוצרה הצעה. שלח את הבקשה המלאה כשהפענוח ב-AI פעיל. לא נשמר דבר.',transport:'none' as const};
        return {...out,actions:checked.actions,transport:'none' as const};
    }
}
