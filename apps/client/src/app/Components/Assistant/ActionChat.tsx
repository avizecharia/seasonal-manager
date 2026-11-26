import { dispatchBusinessDataChanged } from '../../Helpers/Shared/BusinessData.helpers';
import { useEffect, useRef, useState } from 'react';
import { fetchMessages } from '../../Services/Assistant/Assistant.dal';
import { dispatchAlertsChanged } from '../../Helpers/Shared/Alerts.helpers';
interface Item {
    title: string;
    data?: Record<string, unknown>;
}
interface Review {
    confirmationId: string;
    fingerprint: string;
    expiresAt: number;
    items: Item[];
    receipt?: ActionReceipt;
}
interface ActionReceipt {
    id: string;
    items: unknown[];
    refresh: string[];
}
const notifiedActionReceipts=new Set<string>();
const LABELS: Record<string, string> = { nextSeasonExists:'העונה הבאה כבר קיימת',createsNextSeason:'תיווצר עונה חדשה לא פעילה',items:'פריטי מלאי',boxId:'מזהה ארגז',action:'פעולה',goodsType:'סוג סחורה',itemCount:'יחידות בארגז',gradeLabel:'דירוג',lossAmount:'סכום הפסד (₪)',supplierName:'ספק',nextSeason:'העונה הבאה',spoilageLoss:'הפסד מסחורה פגומה (₪)',nextSeasonName:'שם העונה הבאה',keep:'העברה לעונה הבאה',discard:'גריעה מהמלאי',spoil:'סימון כהפסד',notes:'הערות',categoryId:'מזהה קטגוריה',customerId:'מזהה לקוח',completed:'הושלם',cancelled:'בוטל',productId:'מזהה מוצר',consignmentPercent:'עמלת קונסיגנציה (%)',inventoryUnitsRemoved:'יחידות שיוצאות מהמלאי',customerBalanceIncrease:'תוספת ליתרת הלקוח (₪)',newPayments:'תשלומים חדשים שייווצרו',cartonId:'מזהה ארגז',unitPrice:'מחיר מכירה ליחידה',linesSaved:'שורות שיישמרו', mode:'סוג מכירה',on_spot:'במקום',on_credit:'בהקפה',pre_order:'הזמנה מראש',party:'לקוח / ספק', id: 'מזהה', supplierId: 'ספק', species: 'זן', grade: 'דירוג', direction: 'כיוון', from_customer: 'מלקוח', to_supplier: 'לספק', appRecordOnly: 'רישום באפליקציה בלבד, ללא העברת כסף', linkedSales: 'מכירות מקושרות', linkedPayments: 'תשלומים מקושרים', linkedProducts: 'מוצרים מקושרים', linkedPurchases: 'רכישות מקושרות', linkedBoxes: 'ארגזים מקושרים', linkedPurchaseLines: 'שורות רכישה מקושרות', name: 'שם', phone: 'טלפון', email: 'מייל', season: 'עונה', seasonId: 'עונה', customer: 'לקוח', supplier: 'ספק', status: 'מצב', type: 'סוג', basePrice: 'מחיר מכירה ליחידה', purchaseCost: 'מחיר קנייה ליחידה', carryOver: 'עובר לעונה הבאה', alertThreshold: 'סף התראת מלאי', amount: 'סכום (₪)', method: 'אמצעי תשלום', paidAt: 'מועד תשלום', dueDate: 'מועד פירעון', product: 'מוצר', productName: 'מוצר', boxCount: 'ארגזים', itemsPerBox: 'יחידות בארגז', unitCost: 'מחיר קנייה ליחידה', boxPrice: 'מחיר לארגז', lines: 'שורות', quantity: 'יחידות', total: 'סכום כולל', cartons: 'ארגזים', kept: 'עובר לעונה הבאה', spoiled: 'הפסד', discarded: 'נזרק', before: 'לפני', after: 'אחרי', impact: 'השפעה', inventoryAndDebtUnchanged: 'המלאי והחוב לא משתנים בשלב זה', paymentsUnchanged: 'תשלומים קיימים לא משתנים', archived: 'הועבר לארכיון', deleted: 'נמחק', restored: 'שוחזר', draft: 'טיוטה', active: 'פעיל', regular: 'רגילה', consignment: 'קונסיגנציה', cash: 'מזומן', check: 'צ׳ק', bank_transfer: 'העברה בנקאית', bit: 'ביט', credit_card: 'כרטיס אשראי' };
function reviewLabel(key:string,data:Record<string,unknown>){
    const closingItem='boxId' in data && ['keep','discard','spoil'].includes(String(data.action));
    if(closingItem&&key==='carryOver')return 'הגדרת המוצר להעברה בין עונות';
    if(closingItem&&key==='action')return 'הפעולה בסגירה הנוכחית';
    return LABELS[key] ?? key;
}
function Values({ value }: {
    value: unknown;
}) { if (value === null || value === undefined)
    return <>לא הוגדר</>; if (typeof value === 'boolean')
    return <>{value ? 'כן' : 'לא'}</>; if (Array.isArray(value))
    return <ul>{value.map((v, i) => <li key={i}><Values value={v}/></li>)}</ul>; if (typeof value === 'object')
    return <dl>{Object.entries(value as object).map(([k, v]) => <div key={k} className={v !== null && typeof v === 'object' ? 'action-value-group' : undefined}><dt>{reviewLabel(k,value as Record<string,unknown>)}</dt><dd>{['paidAt', 'dueDate'].includes(k) && typeof v === 'number' ? new Date(v).toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem' }) : <Values value={v}/>}</dd></div>)}</dl>; return <>{LABELS[String(value)] ?? String(value)}</>; }
async function api<T>(path: string, body?: unknown): Promise<T> { const r = await fetch('/api/assistant/actions/' + path, { ...(body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json', 'x-proposal-request': '1' }, body: JSON.stringify(body) }) }); const data = await r.json().catch(() => ({})); if (!r.ok)
    throw Error(Array.isArray(data.message) ? data.message.join(' ') : data.message ?? 'הפעולה לא הושלמה'); return data; }
export function ActionChat({ conversation, currentSeasonId }: {
    conversation: number;
    currentSeasonId?: number;
}) {
    const [messages, setMessages] = useState<{
        role: string;
        content: string;
    }[]>([]), [text, setText] = useState(''), [review, setReview] = useState<Review | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(''), [transport, setTransport] = useState('none'), [permissionMode,setPermissionMode]=useState('synthetic_dev_only');
    const inFlight = useRef(false);
    const key = 'assistant-action-review-' + conversation;
    const changed = (receipt:ActionReceipt) => {
        if(!receipt || typeof receipt.id !== 'string' || !Array.isArray(receipt.items) || !Array.isArray(receipt.refresh)) throw Error('לא התקבלה קבלה תקינה');
        if(notifiedActionReceipts.has(receipt.id)) return;
        notifiedActionReceipts.add(receipt.id);
        // All 26 registered actions use one conservative dependency invalidation. Catalog
        // renames/prices also affect foreign labels and totals, beyond receipt.refresh.
        dispatchBusinessDataChanged({domain:'action',seasonId:null,status:null});
        dispatchAlertsChanged();
    };
    useEffect(() => { let live = true;void api<{mode:string}>('status').then(s=>{if(live)setPermissionMode(s.mode);}).catch(()=>undefined); void fetchMessages(conversation).then(v => { if (live)
        setMessages(v); }).catch(() => { if (live)
        setError('לא הצלחנו לטעון את השיחה'); }); const id = sessionStorage.getItem(key); if (id)
        void api<Review>('review/' + id).then(r => { if (!live)
            return; if (r.receipt) {
            sessionStorage.removeItem(key);
            changed(r.receipt);
            setError('הפעולות נשמרו. התוצאה שוחזרה בלי ביצוע נוסף.');
        }
        else if (r.expiresAt > Date.now())
            setReview(r);
        else
            sessionStorage.removeItem(key); }).catch(() => { if (live)
            setError('מצב האישור הקודם לא ידוע, אין לשלוח שוב לפני בדיקה.'); }); return () => { live = false; }; }, [conversation, key]);
    async function send() { if (inFlight.current || !text.trim())
        return; inFlight.current = true; setBusy(true); setError(''); const content = text; try {
        const out = await api<{
            reply: string;
            review?: Review;
            transport?: string;
            preserveReview?:boolean;
        }>(conversation + '/interpret', { text: content, currentSeasonId, requestId: crypto.randomUUID() });
        setTransport(out.transport ?? 'none');
        setMessages(m => [...m, { role: 'user', content }, { role: 'assistant', content: out.reply }]);
        setText('');
        if(!out.preserveReview){setReview(null);sessionStorage.removeItem(key);}
        if (out.review) {
            setReview(out.review);
            sessionStorage.setItem(key, out.review.confirmationId);
        }
    }
    catch (e) {
        setError((e as Error).message + ' לא נשמר שינוי עסקי.');
    }
    finally {
        setBusy(false);
        inFlight.current = false;
    } }
    async function confirm() { if (inFlight.current || !review)
        return; inFlight.current = true; setBusy(true); setError(''); try {
        const status = await api<Review>('review/' + review.confirmationId);
        const receipt = status.receipt ?? await api<ActionReceipt>('review/' + review.confirmationId + '/confirm', { fingerprint: review.fingerprint });
        changed(receipt);
        setMessages(m => [...m, { role: 'assistant', content: 'כל הפעולות נשמרו בהצלחה.' }]);
        setReview(null);
        sessionStorage.removeItem(key);

    }
    catch (e) {
        setError((e as Error).message + ' אם החיבור נותק, לחיצה נוספת בודקת קודם אם הפעולות כבר נשמרו.');
    }
    finally {
        setBusy(false);
        inFlight.current = false;
    } }
    return <div className="assistant-body action-chat" dir="rtl"><p className="muted">{permissionMode==='owner_text_only'?'רק הטקסט החדש שתכתוב נשלח ל־Groq במסלול החינמי, בלי לצרף קטלוג, מלאי או היסטוריית שיחות.':'פעולות בשיחה על נתוני הדמה ב־dev.'} {transport === 'local_read'?'קריאת הנתונים האחרונה בוצעה מקומית, ללא שליחת הנתונים למודל.':transport === 'external_live' ? 'הבקשה האחרונה פוענחה באמצעות מודל.' : 'הפענוח כאן מקומי, ללא קריאה למודל.'} כל שינוי מחייב אישור מפורש.</p><div aria-live="polite">{messages.map((m, i) => <div key={i} className={'assistant-msg ' + m.role}>{m.content}</div>)}</div>{error && <p role="alert">{error}</p>}{review && <section className="action-review" aria-label="בדיקת כל השינויים לפני אישור"><h3>לפני שמירה, בדוק את כל השינויים</h3><p>הפעולות יישמרו יחד או שלא יישמר דבר. שינוי במידע מחייב בדיקה ואישור מחדש.</p>{review.items.map((item, i) => <article key={i}><h4>{item.title}</h4><Values value={item.data}/></article>)}<button type="button" className="primary" disabled={busy || !!text.trim()} onClick={() => void confirm()}>{busy ? 'בודק ושומר...' : 'מאשר את כל השינויים'}</button><button type="button" className="secondary" disabled={busy} onClick={() => { void api('review/' + review.confirmationId + '/cancel', {}).then(() => { setReview(null); sessionStorage.removeItem(key); }).catch(() => setError('לא התקבל אישור הביטול. אין ללחוץ על אישור השינויים.')); }}>לא מאשר</button></section>}<form className="assistant-form" onSubmit={e => { e.preventDefault(); void send(); }}><textarea rows={3} aria-label="בקשת פעולה בשיחה" value={text} maxLength={1500} disabled={busy} onChange={e => setText(e.target.value)} placeholder="למשל: צור לקוח בשם לקוח דמה"/><button type="submit" disabled={busy || !text.trim()}>בדוק בקשה</button></form></div>;
}
