import {israelDayAnchor} from '../../Shared/Helpers/BusinessDate.helpers';
import {affirmativeActionText} from './AssistantAction.literals';
import {isDeepStrictEqual} from 'util';
import type {AssistantAction} from './AssistantAction.contract';
import type {ActionResolverReads} from './AssistantAction.resolver';
const escape=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
/** Independent finite local payment grammar. The ENTIRE authenticated pending
 * text plus current completion must match, and every canonical field must equal
 * the independently reconstructed action. It never sends pending text out.
 * Dates, checks and other word orders currently require the managed full-request
 * path. This is not a bag-of-words or arbitrary evidence-span exception.
 */
export async function wholeLocalPayment(text:string,actions:AssistantAction[],owner:number,season:number|undefined,reads:ActionResolverReads,now=Date.now()):Promise<boolean>{
 if(!affirmativeActionText(text)||actions.length!==1||!Number.isSafeInteger(season))return false;const a=actions[0];if(!/^payment\.(customer|supplier)$/.test(a.kind))return false;
 const supplier=a.kind==='payment.supplier',rows=supplier?await reads.listSuppliers(owner):await reads.listCustomers(owner),id=a.input?.[supplier?'supplierId':'customerId'],party=rows.find(r=>r.id===id);if(!party)return false;
 const name=escape(party.name),label='(?:'+name+'|"'+name+'")',currency='(?:שקל|שקלים|שח|ש"ח|₪)',amount='(?<amount>\\d+(?:[.,]\\d+)?)';
 const methods:[string,string][]=[['מזומן|קאש','cash'],['העברה בנקאית|העברה','bank_transfer'],['ביט','bit'],['אשראי|כרטיס אשראי','card']];
 for(const [alias,method]of methods){const source=supplier?'שילמתי לספק '+label+' '+amount+' '+currency+' ב(?:'+alias+')':label+' שילם '+amount+' '+currency+' ב(?:'+alias+')';const match=new RegExp('^'+source+'[.!]?$','u').exec(text.trim());if(!match)continue;
  const paidAt=israelDayAnchor(now),expected={seasonId:season,[supplier?'supplierId':'customerId']:id,method,amount:Number(match.groups!.amount.replace(',','.')),paidAt};
  if(isDeepStrictEqual(expected,a.input))return true;
 }
 return false;
}
