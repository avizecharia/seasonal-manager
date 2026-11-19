import { useEffect, useRef, useState } from "react";
import type { CustomerProposalPreview } from "@seasonal-manager/shared-types";
import "./order-proposal.css";
import "./customer-proposal.css";
const examples = [
  { label: "איסוף פרטי דמה", text: "שם: לקוח דמה חדש\nטלפון: 050-0000000\nמייל: fake@example.invalid" },
  { label: "תיקון השם", text: "שם: לקוח דמה מתוקן" },
  { label: "שם שכבר קיים", text: "שם: לקוח דמה" },
  { label: "מחיקת מייל מההצעה", text: "מחק את המייל" },
];
export function CustomerProposalChat({ preview, messages, onSend, enabled }: {
 preview: CustomerProposalPreview;
 messages: { role: string; text: string }[];
 onSend: (text: string, revision: number) => Promise<void>;
 enabled: boolean;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const scrollToLatest = () => { if (list.current) list.current.scrollTop = list.current.scrollHeight; };
    const frame = requestAnimationFrame(scrollToLatest);
    const observer = new ResizeObserver(scrollToLatest);
    if (list.current) observer.observe(list.current);
    window.addEventListener("resize", scrollToLatest);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); window.removeEventListener("resize", scrollToLatest); };
  }, [messages.length]);
  const send = async () => {
    if (!enabled || lock.current || !text.trim()) return;
    lock.current = true; setBusy(true); setError("");
    try { await onSend(text, preview.revision); setText(""); }
    catch { setError("התיקון לא הושלם. לא נשמר לקוח בעסק. אפשר לנסות שוב או לפתוח מחדש."); }
    finally { lock.current = false; setBusy(false); }
  };
  return <main className="order-proposal customer-local" dir="rtl">
    <header>
      <p className="proposal-eyebrow">דמו קבוע · נתוני דמה בלבד · ללא מודל</p>
      <h1>הצעה ללקוח חדש</h1>
      <p>טיוטת השיחה נשמרת לפתיחה מחדש. לא נוצר לקוח בעסק.</p>
    </header>
    {!enabled && <p role="status" className="proposal-issues">מסלול הדמה כבוי. אפשר לקרוא טיוטה קיימת, אך לא לשלוח תיקונים.</p>}
    {error && <p role="alert" className="proposal-issues">{error}</p>}
    <aside className="customer-demo-note">
      <strong>זה אינו פענוח שפה חופשית.</strong> דוגמאות הבדיקה משתמשות בשורות קבועות: שם:, טלפון:, מייל:. אפשר לטעון דוגמה, לערוך ולשלוח לתצוגת הדמה. בדיקת שמות מול רשומות הדמה המאושרות בלבד.
    </aside>
    <div className="proposal-grid">
      <section className="proposal-preview" aria-label="פרטי הצעת הלקוח">
        <h2>פרטי ההצעה <small>גרסה {preview.revision}</small></h2>
        <p className="customer-status" role="status">{preview.issues.includes("cancelled") ? "ההצעה בוטלה" : preview.readyForReview ? "מוכנה לבדיקה בלבד" : "נדרשת השלמה או תיקון"}</p>
        <dl>
          <div><dt>שם הלקוח</dt><dd data-testid="customer-name">{preview.fields.name ?? "טרם נמסר"}</dd></div>
          <div><dt>טלפון · לא חובה</dt><dd data-testid="customer-phone" dir="auto">{preview.fields.phone ?? "לא נמסר"}</dd></div>
          <div><dt>מייל · לא חובה</dt><dd data-testid="customer-email" dir="auto">{preview.fields.email ?? "לא נמסר"}</dd></div>
        </dl>
        {preview.question && <p className="proposal-issues" role="alert">{preview.question}</p>}
        {preview.issues.includes("duplicate_name") && <p className="proposal-footnote">השם חסום להצעה חדשה בדמו. לא בוצעו מיזוג, שחזור או שינוי של לקוח קיים.</p>}
        <div className="customer-no-save"><strong>לא נוצר לקוח בעסק</strong><p>רק טיוטת השיחה נשמרת אוטומטית. אין כפתור ליצירת לקוח, וגם הודעת "שמור" לא יוצרת לקוח.</p></div>
      </section>
      <section className="proposal-conversation" aria-label="שיחת דמה מקומית">
        <h2>שיחת דמה</h2>
        <details><summary>דוגמאות לבדיקה</summary><div className="customer-examples">{examples.map((example) => <button key={example.label} type="button" onClick={() => setText(example.text)} disabled={!enabled || busy || preview.issues.includes("cancelled")}>{example.label}</button>)}</div></details>
        <ol className="proposal-messages" ref={list} aria-label="הודעות הדמו">{messages.map((message, i) => <li className={message.role} key={i}><span className="sr-only">{message.role === "user" ? "הודעת בדיקה: " : "תשובת דמה: "}</span>{message.text}</li>)}</ol>
        <form onSubmit={(event) => { event.preventDefault(); void send(); }}>
          <label htmlFor="customer-message">מה להוסיף או לתקן בדמו?</label>
          <textarea id="customer-message" rows={3} value={text} onChange={(event) => setText(event.target.value)} disabled={!enabled || busy || preview.issues.includes("cancelled")} maxLength={800} placeholder="שם: לקוח דמה חדש" />
          <button type="submit" disabled={!enabled || busy || !text.trim() || preview.issues.includes("cancelled")}>שלח לתצוגת דמה</button>
        </form>
        <p className="proposal-footnote">הטיוטה וההודעות נשמרות בחשבון הדמה כדי לפתוח שוב. לא נוצר לקוח בעסק, ואין פנייה למודל.</p>
      </section>
    </div>
  </main>;
}
