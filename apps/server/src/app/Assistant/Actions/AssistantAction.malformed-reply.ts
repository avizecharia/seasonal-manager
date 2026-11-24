import {ProposalDiagnosticError} from '../Helpers/Assistant.proposal-diagnostics';
/** Fixed whole-request clarification only. Never inspect/echo a model value,
 * invent missing facts, retry, return actions, or create a pending subset. */
export function malformedActionReply(error:unknown){
 if(!(error instanceof ProposalDiagnosticError)||!['invalid_candidate_json','invalid_candidate','invalid_response'].includes(error.code))return null;
 return {status:'clarification' as const,reply:'תשובת המודל לא עברה את הבדיקה, ולכן לא נוצרה הצעה לאישור ולא נשמר שינוי עסקי. אפשר לשלוח מחדש את הבקשה המלאה, כולל כל הפעולות שצריכות להתבצע יחד, השמות והכמויות הרלוונטיים.',transport:'external_live' as const};
}
