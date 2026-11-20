import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import "./order-proposal.css";
import "./lane-review.css";

export interface LaneMessage {
  role: string;
  text: string;
}
export interface LaneExample {
  label: string;
  text: string;
}

/** Integer agorot -> exact 2-decimal shekel display. Render-only; the stored
 * and signed amounts stay integer agorot on the server. */
export const formatAgorot = (agorot: number): string =>
  `₪${(Math.trunc(agorot) / 100).toFixed(2)}`;

/** Generic review-only lane shell for the chat creation lanes (supplier,
 * purchase). One shell, per-lane details injected - no per-lane copy of the
 * chat mechanics. Nothing here saves: final creation happens only from the
 * separate explicit confirmation control. */
export interface LaneSavedState {
  /** Post-commit read-only state, derived from the stored receipt: replaces
   * the review-only eyebrow/note/status so nothing claims "not saved" after
   * the final confirmation committed. */
  eyebrow: string;
  note: ReactNode;
  status: string;
}

export function LaneChatShell({
  title,
  eyebrow,
  note,
  status,
  saved,
  question,
  issues,
  revision,
  details,
  examples,
  messages,
  onSend,
  enabled,
  emptyHint,
}: {
  title: string;
  eyebrow: string;
  note: ReactNode;
  status: string;
  saved?: LaneSavedState;
  question: string | null;
  issues: string[];
  revision: number;
  details: ReactNode;
  examples: LaneExample[];
  messages: LaneMessage[];
  onSend: (text: string, revision: number) => Promise<void>;
  enabled: boolean;
  emptyHint: string;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const scrollToLatest = () => {
      if (list.current) list.current.scrollTop = list.current.scrollHeight;
    };
    const frame = requestAnimationFrame(scrollToLatest);
    const observer = new ResizeObserver(scrollToLatest);
    if (list.current) observer.observe(list.current);
    window.addEventListener("resize", scrollToLatest);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", scrollToLatest);
    };
  }, [messages.length]);
  const send = async () => {
    if (!enabled || lock.current || !text.trim()) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await onSend(text, revision);
      setText("");
    } catch {
      setError("התיקון לא הושלם. לא נשמר דבר. אפשר לנסות שוב או לפתוח מחדש.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  return (
    <main className="order-proposal lane-review" dir="rtl">
      <header>
        <p className="proposal-eyebrow">{saved ? saved.eyebrow : eyebrow}</p>
        <h1>{title}</h1>
        <aside className="customer-demo-note">{saved ? saved.note : note}</aside>
      </header>
      {!enabled && !saved && (
        <p role="status" className="proposal-issues">
          המסלול כבוי. אפשר לקרוא טיוטה קיימת, אך לא לשלוח תיקונים.
        </p>
      )}
      {error && (
        <p role="alert" className="proposal-issues">
          {error}
        </p>
      )}
      <div className="proposal-grid">
        <section className="proposal-preview" aria-label={`פרטי ${title}`}>
          <h2>
            פרטי ההצעה <small>גרסה {revision}</small>
          </h2>
          <p className="customer-status" role="status">
            {saved ? saved.status : status}
          </p>
          {details}
          {question && (
            <p className="proposal-issues" role="alert">
              {question}
            </p>
          )}
          {issues.length > 0 && (
            <ul className="proposal-issues" aria-label="בעיות בהצעה">
              {issues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
          )}
        </section>
        <section className="proposal-chat" aria-label="שיחת ההצעה">
          <ol ref={list} className="proposal-messages">
            {messages.length === 0 && <li className="lane-empty">{emptyHint}</li>}
            {messages.map((m, i) => (
              <li key={i} className={m.role === "user" ? "from-user" : "from-assistant"}>
                {m.text}
              </li>
            ))}
          </ol>
          {!saved && (
            <div className="lane-examples" aria-label="דוגמאות">
              {examples.map((ex) => (
                <button key={ex.label} type="button" onClick={() => setText(ex.text)}>
                  {ex.label}
                </button>
              ))}
            </div>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <textarea
              aria-label="תיקון ההצעה"
              value={text}
              onChange={(e) => setText(e.target.value)}
              disabled={!enabled || busy}
              rows={3}
            />
            <button type="submit" disabled={!enabled || busy || !text.trim()}>
              {busy ? "שולח..." : "שלח תיקון"}
            </button>
          </form>
        </section>
      </div>
    </main>
  );
}
