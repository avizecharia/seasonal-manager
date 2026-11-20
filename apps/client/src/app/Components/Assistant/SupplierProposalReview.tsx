import type {
  SupplierProposalPreview,
} from "@seasonal-manager/shared-types";
import {
  LaneChatShell,
  type LaneMessage,
} from "./LaneReview";

const examples = [
  { label: "ספק חדש", text: "שם: ספק דמה חדש\nטלפון: 050-0000000" },
  { label: "תיקון השם", text: "שם: ספק דמה מתוקן" },
  { label: "מחיקת טלפון", text: "מחק את הטלפון" },
  { label: "ביטול", text: "בטל את הספק" },
];

const statusOf = (preview: SupplierProposalPreview): string =>
  preview.issues.includes("cancelled")
    ? "ההצעה בוטלה"
    : preview.readyForReview
      ? "מוכנה לבדיקה בלבד"
      : "נדרשת השלמה או תיקון";

/** Supplier lane review card: review-only. Creating the supplier happens only
 * from the separate explicit confirmation, never from this chat. */
export function SupplierProposalReview({
  preview,
  messages,
  onSend,
  enabled,
}: {
  preview: SupplierProposalPreview;
  messages: LaneMessage[];
  onSend: (text: string, revision: number) => Promise<void>;
  enabled: boolean;
}) {
  return (
    <LaneChatShell
      title="הצעה לספק חדש"
      eyebrow="טיוטת שיחה · לא נשמר ספק"
      note={
        <>
          <strong>שום דבר לא נשמר מהצ׳אט.</strong> הספק נוצר רק באישור הסופי
          הנפרד. ביטול דורש ניסוח מפורש: &quot;בטל את הספק&quot;.
        </>
      }
      status={statusOf(preview)}
      question={preview.question}
      issues={[]}
      revision={preview.revision}
      details={
        <dl>
          <div>
            <dt>שם הספק</dt>
            <dd data-testid="supplier-name">{preview.fields.name ?? "טרם נמסר"}</dd>
          </div>
          <div>
            <dt>טלפון · לא חובה</dt>
            <dd data-testid="supplier-phone" dir="auto">
              {preview.fields.phone ?? "לא נמסר"}
            </dd>
          </div>
          <div>
            <dt>מייל · לא חובה</dt>
            <dd data-testid="supplier-email" dir="auto">
              {preview.fields.email ?? "לא נמסר"}
            </dd>
          </div>
        </dl>
      }
      examples={examples}
      messages={messages}
      onSend={onSend}
      enabled={enabled}
      emptyHint="כתוב את פרטי הספק החדש, למשל: שם: משה כהן"
    />
  );
}
