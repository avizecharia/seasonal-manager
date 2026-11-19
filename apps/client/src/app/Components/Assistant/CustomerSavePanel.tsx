import { useEffect, useRef, useState } from 'react';
import type { CustomerSaveReceipt, CustomerSaveReview, CustomerSaveRecovery } from '@seasonal-manager/shared-types';
import { commitCustomerSave, recoverCustomerSave, reviewCustomerSave } from '../../Services/Assistant/Assistant.dal';
export function CustomerSavePanel({ id, revision, ready, enabled, initial, onState }: {
  id:number; revision:number; ready:boolean; enabled:boolean;
  initial?:CustomerSaveRecovery;
  onState:(available:boolean,saved:boolean)=>void;
}) {
  const [available,setAvailable]=useState(false), [receipt,setReceipt]=useState<CustomerSaveReceipt>(),
    [review,setReview]=useState<CustomerSaveReview>(), [mode,setMode]=useState<CustomerSaveRecovery['mode']>('disabled'), [expired,setExpired]=useState(false), [busy,setBusy]=useState(false), [error,setError]=useState('');
  const lock=useRef(false), generation=useRef(0);
  useEffect(()=>{ let live=true;generation.current++;setReview(undefined);setReceipt(undefined);setAvailable(false);setError('');
    if(initial){setAvailable(initial.available);setReceipt(initial.receipt);setMode(initial.mode);onState(initial.available,!!initial.receipt);return()=>{live=false;generation.current++;};}
    recoverCustomerSave(id).then(r=>{if(live){setAvailable(r.available);setReceipt(r.receipt);setMode(r.mode);onState(r.available,!!r.receipt);}}).catch(()=>{if(live)onState(false,false);});
    return()=>{live=false;generation.current++;};
  },[id]);
  useEffect(()=>{generation.current++;lock.current=false;setBusy(false);setReview(undefined);setError('');},[revision]);
  useEffect(()=>{setExpired(false);if(!review)return;const timer=setTimeout(()=>setExpired(true),Math.max(0,review.expiresAt-Date.now()));return()=>clearTimeout(timer);},[review]);
  if(!available&&!receipt)return null;
  const act=async(commit:boolean)=>{
    if(lock.current)return;lock.current=true;setBusy(true);setError('');const token=generation.current;
    try {
      if(commit&&review){
        const result=await commitCustomerSave(id,review.confirmationId,review.fingerprint);
        if(token===generation.current){setReceipt(result);setReview(undefined);onState(available,true);}
      }else{
        const result=await reviewCustomerSave(id,revision);
        if(token===generation.current)setReview(result);
      }
    }catch{
      if(token===generation.current){
        // A response can be lost after commit. Recover before offering a retry.
        const recovered=await recoverCustomerSave(id).catch(()=>null);
        if(token!==generation.current)return;
        if(recovered?.receipt){setReceipt(recovered.receipt);setReview(undefined);onState(recovered.available,true);}
        else setError(commit ? 'לא ניתן לאשר שהשמירה הושלמה. לא ליצור לקוח נוסף. אפשר לנסות שוב עם אותו אישור או לפתוח מחדש.' : 'לא ניתן להכין אישור. לא נוצר לקוח. רענן את הטיוטה ובדוק את הפרטים שוב.');
      }
    }finally{if(token===generation.current){setBusy(false);lock.current=false;}}
  };
  return <section dir="rtl" className="customer-save-panel" aria-label="אישור יצירת לקוח">
    <h2>{receipt?'הלקוח נוצר':'יצירת לקוח באישור מפורש'}</h2>
    {receipt?<p role="status">נוצר לקוח: {receipt.name}. פתיחה מחדש או לחיצה חוזרת לא ייצרו לקוח נוסף.</p>:<>
      <p>{mode==='managed_dev_confirmation'?'בדיקה מוגבלת באתר הבדיקות, ללא מודל חיצוני.':'בדיקה מקומית בלבד, ללא מודל חיצוני.'} רק אישור הכפתור ייצור רשומת לקוח. הודעת "שמור" בשיחה לא שומרת.</p>
      {review?<div>
        <h3>ליצור את הלקוח הבא?</h3>
        <dl><dt>שם</dt><dd>{review.fields.name}</dd><dt>טלפון</dt><dd dir="auto">{review.fields.phone??'לא נמסר'}</dd><dt>מייל</dt><dd dir="auto">{review.fields.email??'לא נמסר'}</dd></dl>
        <p>גרסה {review.revision}. {expired ? "האישור פג. חזור לטיוטה ובדוק מחדש." : "האישור תקף לדקה."} לא ייווצרו הזמנה או תשלום.</p>
        <button type="button" disabled={busy||!enabled||expired||Date.now()>=review.expiresAt} onClick={()=>void act(true)}>{busy?'שומר...':'מאשר יצירת הלקוח'}</button>
        <button type="button" disabled={busy} onClick={()=>setReview(undefined)}>חזרה לטיוטה</button>
      </div>:<button type="button" disabled={busy||!ready||!enabled} onClick={()=>void act(false)}>{busy?'בודק...':'בדוק פרטים לפני יצירה'}</button>}
      {error&&<p role="alert">{error}</p>}
    </>}
  </section>;
}
