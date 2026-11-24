import { useEffect, useRef, useState } from "react";
import "./order-commit-review.css";

/** Injected transport only. Not mounted in the app or connected to a save endpoint. */
export type ReviewAction = "draft" | "active";
export interface CommitReview {
  confirmationId: string;
  fingerprint: string;
  revision: number;
  expiresAt: number;
  action: ReviewAction;
  season: string;
  customer: string;
  lines: {
    product: string;
    supplier: string;
    grade: string;
    cartons: number;
    unitsPerCarton: number;
    unitPrice: number;
    total: number;
  }[];
  total: number;
}
export interface CommitReceipt {
  id: string;
  action: ReviewAction;
  total: number;
  /** The season the save committed into, pinned by the server at commit time (absent on older stored receipts). */
  seasonId?: number;
}
export interface ReviewAdapter {
  review(action: ReviewAction, revision: number): Promise<CommitReview>;
  commit(confirmationId: string, fingerprint: string): Promise<CommitReceipt>;
  openOrder(receipt: CommitReceipt): void;
}
export class ReviewInvalid extends Error {}
const money = (n: number) =>
  n.toLocaleString("he-IL", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
export function OrderCommitReview({
  revision,
  enabled = true,
  adapter,
  now = Date.now,
  initialReview = null,
  initialReceipt = null,
  initialUncertain = false,
}: {
  revision: number;
  enabled?: boolean;
  adapter: ReviewAdapter;
  now?: () => number;
  initialReview?: CommitReview | null;
  initialReceipt?: CommitReceipt | null;
  initialUncertain?: boolean;
}) {
  const [review, setReview] = useState<CommitReview | null>(initialReview);
  const [receipt, setReceipt] = useState<CommitReceipt | null>(initialReceipt);
  const [pending, setPending] = useState(false),
    [error, setError] = useState("");
  const [uncertain, setUncertain] = useState(initialUncertain),
    [clock, setClock] = useState(now());
  const generation = useRef(0),
    busy = useRef(false),
    commitAttempt = useRef<CommitReview | null>(
      initialUncertain ? initialReview : null,
    );
  useEffect(() => {
    const timer = setInterval(() => setClock(now()), 500);
    return () => clearInterval(timer);
  }, [now]);
  useEffect(() => {
    generation.current++;
    if (!commitAttempt.current) {
      setReview(null);
      setError("");
      setUncertain(false);
    }
  }, [revision, adapter]);
  const stale =
    !!review && (review.revision !== revision || clock >= review.expiresAt);
  async function prepare(action: ReviewAction) {
    if (busy.current || uncertain || receipt) return;
    busy.current = true;
    setPending(true);
    setError("");
    setReview(null);
    const token = ++generation.current;
    try {
      const next = await adapter.review(action, revision);
      if (token !== generation.current) return;
      if (
        next.action !== action ||
        next.revision !== revision ||
        next.expiresAt <= now()
      )
        throw new ReviewInvalid();
      setReview(next);
      setClock(now());
    } catch {
      if (token === generation.current)
        setError("ההצעה השתנתה או שאי אפשר לבדוק אותה כרגע. יש לבדוק מחדש.");
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  async function confirm() {
    if (
      busy.current ||
      !review ||
      receipt ||
      ((stale || now() >= review.expiresAt) && !uncertain)
    )
      return;
    busy.current = true;
    setPending(true);
    setError("");
    commitAttempt.current = review;
    try {
      const saved = await adapter.commit(
        review.confirmationId,
        review.fingerprint,
      );
      setReceipt(saved);
      setUncertain(false);
    } catch (e) {
      if (e instanceof ReviewInvalid) {
        commitAttempt.current = null;
        setReview(null);
        setUncertain(false);
        setError("האישור כבר לא תקף. לא בוצעה שמירה בבקשה זו. יש לבדוק מחדש.");
      } else {
        setUncertain(true);
        setError(
          "לא התקבל אישור שהפעולה הסתיימה. אין ליצור הזמנה נוספת. בדקו את תוצאת אותה בקשה.",
        );
      }
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  if (receipt)
    return (
      <section className="commit-review" dir="rtl" aria-label="תוצאת שמירה">
        <p className="commit-kicker">בדיקה מקומית • נתוני דמה בלבד</p>
        <h2>
          {receipt.action === "draft" ? "נשמרה הזמנה כטיוטה" : "אושרה הזמנה"}
        </h2>
        <p>
          {receipt.action === "draft"
            ? "הטיוטה העסקית נשמרה. לא נתפס מלאי."
            : "ההזמנה נשמרה והמלאי נשמר עבורה."}
        </p>
        <p>סכום בעת השמירה: {money(receipt.total)} ₪</p>
        <p>
          מזהה תוצאה: <bdi>{receipt.id}</bdi>
        </p>
        <p>ההצעה הזו כבר נשמרה. שינויים נוספים נעשים בעריכת ההזמנה.</p>
        <button onClick={() => adapter.openOrder(receipt)}>
          פתיחת ההזמנה לעריכה
        </button>
      </section>
    );
  return (
    <section className="commit-review" dir="rtl" aria-label="אישור שמירת הזמנה">
      <p className="commit-kicker">בדיקה מקומית • נתוני דמה בלבד</p>
      <h2>בדיקה לפני שמירה</h2>
      <p>זו הצעה בשיחה בלבד. עדיין לא נשמרה הזמנה ולא נתפס מלאי.</p>
      <div className="commit-actions">
        <button
          disabled={!enabled || pending || uncertain}
          onClick={() => prepare("draft")}
        >
          בדיקה לשמירה כטיוטה<span>הזמנה נשמרת, ללא תפיסת מלאי</span>
        </button>
        <button
          disabled={!enabled || pending || uncertain}
          onClick={() => prepare("active")}
        >
          בדיקה לאישור הזמנה<span>הזמנה פעילה ששומרת מלאי</span>
        </button>
      </div>
      {pending && <p role="status">בודק את הבקשה...</p>}
      {error && (
        <p role="alert" className="commit-warning">
          {error}
        </p>
      )}
      {review && (
        <div className="commit-manifest">
          <h3>
            {review.action === "draft"
              ? "שמירה כטיוטה עסקית"
              : "אישור הזמנה פעילה"}
          </h3>
          <p>
            עונה: <strong>{review.season}</strong>
          </p>
          <p>
            לקוח: <strong>{review.customer}</strong>
          </p>
          {review.lines.map((line, i) => (
            <article key={i}>
              <h4>{line.product}</h4>
              <p>
                {line.supplier} · דרגה: {line.grade}
              </p>
              <p>
                {line.cartons} קרטונים × {line.unitsPerCarton} יחידות ={" "}
                {line.cartons * line.unitsPerCarton} יחידות
              </p>
              <p>מחיר ליחידה: {money(line.unitPrice)} ₪</p>
              <p>סכום הפריט: {money(line.total)} ₪</p>
            </article>
          ))}
          <p className="commit-total">סך הכול: {money(review.total)} ₪</p>
          <p className="commit-effect">
            {review.action === "draft"
              ? "תישמר הזמנה כטיוטה עסקית, ללא תפיסת מלאי."
              : "תישמר הזמנה פעילה. הקרטונים המוצגים יישמרו עבורה ולא יהיו זמינים להזמנה אחרת."}
          </p>
          {!uncertain && (
            <p>
              האישור תקף עד{" "}
              {new Date(review.expiresAt).toLocaleTimeString("he-IL")}. שינוי
              בפריטים, במחיר או בזמינות מחייב בדיקה ואישור מחדש.
            </p>
          )}
          {stale && !uncertain && (
            <p role="alert" className="commit-warning">
              האישור פג או שההצעה השתנתה. יש לבחור בדיקה מחדש, לא נשמור לפי
              תצוגה ישנה.
            </p>
          )}
          <button
            className="commit-confirm"
            disabled={
              (!enabled && !uncertain) || pending || (stale && !uncertain)
            }
            onClick={confirm}
          >
            {uncertain
              ? "בדיקת תוצאת אותה בקשה"
              : review.action === "draft"
                ? "מאשר שמירת טיוטה ללא תפיסת מלאי"
                : "מאשר הזמנה ותפיסת מלאי"}
          </button>
          {!uncertain && (
            <button disabled={pending} onClick={() => setReview(null)}>
              חזרה להצעה ללא שמירה
            </button>
          )}
        </div>
      )}
    </section>
  );
}

