import type {ActionCandidateField} from './AssistantAction.candidate';
import {literalMask} from './AssistantAction.literals';
import {wholeNumericEvidence} from './AssistantAction.numeric-evidence';
/** Narrow representation fallback: a number-only amount citation can use its
 * immediately adjacent explicit currency in the same already-owned clause.
 * No exchange rates, guessed currency, name repair or cross-clause lookup. */
export function paymentAmountCurrencyEvidence(field:ActionCandidateField|undefined,ownedClause:string):boolean {
 if(!field)return false;
 // Existing explicit-currency evidence contract stays unchanged.
 if(/(?:שקל|שח|ש"ח|₪|shekel|ILS|amount|סכום)/i.test(field.evidence))return true;
 if(typeof field.value!=='number'||!Number.isFinite(field.value)||!wholeNumericEvidence(field.value,field.evidence,ownedClause))return false;
 // Only canonical plain number-only evidence enters this new fallback.
 if(field.evidence!==String(field.value)||!/^\d+(?:\.\d+)?$/.test(field.evidence))return false;
 // Another currency in this clause is a conflict, never infer conversion.
 if(/[$€£]|\b(?:USD|EUR|GBP|dollars?|euros?|pounds?)\b|דולר|אירו|יורו|ליש["׳']?ט/iu.test(ownedClause))return false;
 const visible=literalMask(ownedClause);if(visible===null)return false;
 // Bind the currency to the SAME visible whole token, preserving offsets/signs.
 const tokens=[...visible.matchAll(/[+-]?\d+(?:[.,]\d+)*/gu)];
 const monetary=tokens.filter(t=>/^\s*(?:שקלים|שקל|ש"ח|שח|₪|shekels?|ILS)(?=$|[\s,;.!?])/iu.test(visible.slice(t.index!+t[0].length)));
 if(monetary.length!==1)return false;
 const same=tokens.filter(t=>t[0]===field.evidence);
 if(same.length!==1)return false;
 const token=same[0],start=token.index!,end=start+token[0].length;
 // Do not drop a sign, even if another lexical rule permits a Hebrew prefix.
 if(start>0&&/[+\-\d.,]/u.test(visible[start-1]))return false;
 const tail=visible.slice(end);
 return /^\s*(?:שקלים|שקל|ש"ח|שח|₪|shekels?|ILS)(?=$|[\s,;.!?])/iu.test(tail);
}
