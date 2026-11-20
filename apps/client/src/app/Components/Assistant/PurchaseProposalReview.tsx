import { GoodsType, type PurchaseProposalPreview } from "@seasonal-manager/shared-types";
import {
  LaneChatShell,
  formatAgorot,
  type LaneMessage,
  type LaneSavedState,
} from "./LaneReview";

const examples = [
  {
    label: "שורה עם מחיר ליחידה",
    text: "ספק: משה כהן\nסוג: רגיל\nשורה: עגבניה | 10 | 20 | מחיר 3.5",
  },
  {
    label: "שורה עם מחיר לארגז מדויק",
    text: "שורה: מלפפון | 100 | 20 | מחיר קרטון 97.42",
  },
  { label: "ספק חדש ברכישה", text: "ספק חדש: דוד לוי טלפון 050-1234567" },
  { label: "ביטול הרכישה", text: "בטל את הרכישה" },
];

const statusOf = (preview: PurchaseProposalPreview): string =>
  preview.cancelled
    ? "ההצעה בוטלה"
    : preview.readyForReview
      ? "מוכנה לבדיקה בלבד"
      : "נדרשת השלמה או תיקון";

const linePrice = (line: PurchaseProposalPreview["lines"][number]): string =>
  line.boxPriceCents != null
    ? `${formatAgorot(line.boxPriceCents)} לארגז`
    : line.unitCost != null
      ? `${formatAgorot(Math.round(line.unitCost * 100))} ליחידה`
      : "ללא מחיר";

/** Purchase lane review card: review-only. The purchase (and any inline new
 * supplier) is created atomically only from the separate explicit final
 * confirmation - never from this chat. */
export function PurchaseProposalReview({
  preview,
  messages,
  onSend,
  enabled,
  saved,
}: {
  preview: PurchaseProposalPreview;
  messages: LaneMessage[];
  onSend: (text: string, revision: number) => Promise<void>;
  enabled: boolean;
  saved?: LaneSavedState;
}) {
  return (
    <LaneChatShell
      title="הצעה לרכישה חדשה"
      eyebrow="טיוטת שיחה · לא נשמרה רכישה"
      note={
        <>
          <strong>שום דבר לא נשמר מהצ׳אט.</strong> הרכישה - וגם ספק חדש אם
          צורף - נוצרים יחד רק באישור הסופי הנפרד. ביטול דורש ניסוח מפורש:
          &quot;בטל את הרכישה&quot;.
        </>
      }
      status={statusOf(preview)}
      saved={saved}
      question={preview.question}
      issues={preview.issues}
      revision={preview.revision}
      details={
        <>
          <dl>
            <div>
              <dt>עונה</dt>
              <dd data-testid="purchase-season">{preview.season ?? "טרם נבחרה"}</dd>
            </div>
            <div>
              <dt>ספק</dt>
              <dd data-testid="purchase-supplier">
                {preview.supplier ??
                  (preview.newSupplierName
                    ? `${preview.newSupplierName} (ספק חדש)`
                    : "טרם נבחר")}
              </dd>
            </div>
            <div>
              <dt>סוג</dt>
              <dd data-testid="purchase-type">
                {preview.type === GoodsType.Regular
                  ? "רגילה"
                  : preview.type === GoodsType.Consignment
                    ? `קונסיגנציה ${preview.consignmentPercent ?? ""}%`
                    : "טרם נבחר"}
              </dd>
            </div>
          </dl>
          <table className="lane-lines">
            <thead>
              <tr>
                <th>מוצר</th>
                <th>ארגזים</th>
                <th>יחידות בארגז</th>
                <th>מחיר</th>
                <th>סכום</th>
              </tr>
            </thead>
            <tbody>
              {preview.lines.map((line) => (
                <tr key={line.product}>
                  <td>{line.product}</td>
                  <td>{line.boxCount}</td>
                  <td>{line.itemsPerBox}</td>
                  <td>{linePrice(line)}</td>
                  <td data-testid={`line-amount-${line.product}`}>
                    {line.amountCents != null ? formatAgorot(line.amountCents) : "-"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="lane-total" data-testid="purchase-total">
            סה״כ: {preview.totalCents != null ? formatAgorot(preview.totalCents) : "טרם חושב"}
          </p>
        </>
      }
      examples={examples}
      messages={messages}
      onSend={onSend}
      enabled={enabled}
      emptyHint="כתוב את פרטי הרכישה, למשל: ספק: משה כהן"
    />
  );
}
