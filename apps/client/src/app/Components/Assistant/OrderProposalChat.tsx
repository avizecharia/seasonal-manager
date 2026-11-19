import { useEffect, useRef, useState } from "react";
import type { OrderProposalPreview } from "@seasonal-manager/shared-types";
import "./order-proposal.css";

export interface ProposalChatMessage {
  id: number;
  role: "user" | "assistant";
  text: string;
}
/** Presentation-only component. Its adapter owns resolution; this component has no API or save path. */
export function OrderProposalChat({
  preview,
  messages,
  onSend,
  enabled = true,
  reviewAvailable = false,
}: {
  enabled?: boolean;
  reviewAvailable?: boolean;
  preview: OrderProposalPreview;
  messages: ProposalChatMessage[];
  onSend: (text: string, revision: number) => Promise<void>;
}) {
  const [text, setText] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const busy = useRef(false);
  const messageList = useRef<HTMLOListElement>(null);
  useEffect(() => {
    if (messageList.current)
      messageList.current.scrollTop = messageList.current.scrollHeight;
  }, [messages.length]);
  const send = async () => {
    if (!enabled || busy.current || !text.trim()) return;
    busy.current = true;
    setPending(true);
    setError("");
    try {
      await onSend(text, preview.revision);
      setText("");
    } catch {
      setError("התיקון לא הושלם. ההצעה הקודמת נשארה. אפשר לנסות שוב.");
    } finally {
      busy.current = false;
      setPending(false);
    }
  };
  const nis = (n: number) =>
    new Intl.NumberFormat("he-IL", {
      style: "currency",
      currency: "ILS",
    }).format(n);
  return (
    <section className="order-proposal" dir="rtl" aria-label="הצעת הזמנה בשיחה">
      <header>
        <p className="proposal-eyebrow">
          אב־טיפוס · רשומות ומחירים מדומים בלבד
        </p>
        <h1>הצעה להזמנה</h1>
        <p role="status">לא נשמרה כהזמנה. מלאי אינו משוריין.</p>
      </header>
      {!enabled && (
        <p role="status" className="proposal-issues">
          מסלול הצעת הדמה כבוי. אפשר לקרוא, אך לא לשלוח תיקונים.
        </p>
      )}
      <div className="proposal-grid">
        <section className="proposal-preview" aria-label="תצוגת ההצעה">
          <h2>
            פרטי ההצעה <small>גרסה {preview.revision}</small>
          </h2>
          <dl>
            <div>
              <dt>עונה</dt>
              <dd>{preview.season ?? "טרם נבחרה"}</dd>
            </div>
            <div>
              <dt>לקוח</dt>
              <dd>{preview.customer ?? "טרם נבחר"}</dd>
            </div>
          </dl>
          {preview.lines.map((l, i) => (
            <article className="proposal-line" key={i}>
              <h3>{l.product}</h3>
              <p>
                {l.supplier} · {l.grade}
              </p>
              <dl>
                <div>
                  <dt>קרטונים</dt>
                  <dd>{l.cartons}</dd>
                </div>
                <div>
                  <dt>יחידות בקרטון</dt>
                  <dd>{l.unitsPerCarton}</dd>
                </div>
                <div>
                  <dt>סך יחידות</dt>
                  <dd>{l.units}</dd>
                </div>
                <div>
                  <dt>מחיר ליחידה</dt>
                  <dd>{nis(l.unitPrice)}</dd>
                </div>
              </dl>
              <p className="proposal-line-total">
                {l.units} יחידות × {nis(l.unitPrice)} ={" "}
                <strong>{nis(l.total)}</strong>
              </p>
              <small>
                זמינות בדגימה: {l.availableCartons} קרטונים, לא שמורים להצעה
              </small>
            </article>
          ))}
          {preview.issues.length > 0 && (
            <div className="proposal-issues">
              <h3>{preview.cancelled ? "ההצעה בוטלה" : "נדרשת השלמה"}</h3>
              <ul>
                {preview.issues.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ul>
            </div>
          )}
          <p className="proposal-total">
            סך ההצעה{" "}
            <strong>
              {preview.total === null ? "טרם נקבע" : nis(preview.total)}
            </strong>
          </p>
          <p className="proposal-footnote">
            {reviewAvailable
              ? 'כתיבת "כן" או "שמור" בשיחה אינה שומרת הזמנה. שמירה רק לאחר בדיקה ואישור מפורש במסך האישור הנפרד למטה.'
              : 'גם כתיבת "כן" או "שמור" לא יוצרת הזמנה. אין כאן שמירה, הפעלה, תשלום או מסירה.'}
          </p>
        </section>
        <section className="proposal-conversation" aria-label="תיקונים בשיחה">
          <h2>בונים בשיחה</h2>
          <p className="proposal-footnote">
            פענוח ניסיוני של בקשות להצעה, בנתוני דמה בלבד. התמיכה בניסוחים עדיין
            מוגבלת; יש לבדוק את פרטי ההצעה. דבר לא נשמר כהזמנה ולא משוריין מלאי
            ללא אישור נפרד.
          </p>
          <ol
            ref={messageList}
            className="proposal-messages"
            aria-live="polite"
          >
            {messages.map((m) => (
              <li key={m.id} className={m.role}>
                <span className="sr-only">
                  {m.role === "user" ? "בקשה" : "תשובה"}:{" "}
                </span>
                {m.text}
              </li>
            ))}
          </ol>
          {error && (
            <p role="alert" className="proposal-issues">
              {error}
            </p>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <label htmlFor="proposal-message">מה להוסיף או לתקן?</label>
            <textarea
              id="proposal-message"
              maxLength={800}
              value={text}
              onChange={(e) => setText(e.target.value)}
              disabled={pending || !enabled}
              rows={3}
            />
            <button
              type="submit"
              disabled={!enabled || pending || !text.trim()}
            >
              {pending ? "מעדכן הצעה..." : "שלח לתצוגה"}
            </button>
          </form>
        </section>
      </div>
    </section>
  );
}
