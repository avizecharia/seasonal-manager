import { useEffect, useState } from "react";
import { PurchaseStatus } from "@seasonal-manager/shared-types";
import {
  AssistantApiError,
  confirmPurchaseProposal,
  fetchPurchaseProposal,
  sendPurchaseProposal,
} from "../../Services/Assistant/Assistant.dal";
import { DurableLane } from "./DurableLane";
import { PurchaseProposalReview } from "./PurchaseProposalReview";
import { dispatchAlertsChanged } from "../../Helpers/Shared/Alerts.helpers";
import { dispatchBusinessDataChanged } from "../../Helpers/Shared/BusinessData.helpers";
/**
 * A chat save that committed changes business data: mounted lists and banners
 * refetch without a manual reload. Fires at most once per page session per
 * saved purchase, including a receipt first discovered by a mounted snapshot
 * refetch. Never throws: the save already committed, a notification failure
 * must not unset it.
 */
const notifiedSaves = new Set<string>();
const notifySavedOnce = (
  key: string,
  seasonId: number | null,
  status: "draft" | "active" | null,
) => {
  if (notifiedSaves.has(key)) return;
  notifiedSaves.add(key);
  try {
    dispatchBusinessDataChanged({
      domain: "purchase",
      seasonId,
      status,
    });
    dispatchAlertsChanged();
  } catch {
    /* notification only; the committed save stands */
  }
};
/** Fires the change notification once when a saved receipt is present. */
function SavedNoticeEffect({
  onceKey,
  seasonId,
  status,
}: {
  onceKey: string;
  seasonId: number | null;
  status: "draft" | "active" | null;
}) {
  useEffect(() => {
    notifySavedOnce(onceKey, seasonId, status);
  }, [onceKey, seasonId, status]);
  return null;
}

/**
 * Purchase lane container: review-only chat staging plus the separate
 * explicit final confirmation - the lane's only save path. Before saving,
 * the reviewer explicitly picks the purchase status (טיוטה/פעילה), exactly
 * like the regular purchase form; the chosen status stays visible and is
 * persisted atomically with the purchase.
 */
export function DurablePurchaseProposal({ id }: { id: number }) {
  const [confirming, setConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState("");
  const [receipt, setReceipt] = useState<{
    purchaseId: number;
    status: PurchaseStatus;
    seasonId: number | null;
  } | null>(null);
  // Mirrors the regular purchase form's default (emptyPurchaseForm: פעילה).
  const [status, setStatus] = useState<"draft" | "active">("active");

  const statusLabel = (s: "draft" | "active") =>
    s === "active" ? "פעילה" : "טיוטה";

  return (
    <DurableLane
      id={id}
      enabled
      fetchSnapshot={fetchPurchaseProposal}
      sendTurn={sendPurchaseProposal}
      staleCode="purchase_proposal_stale"
      loadingLabel="טוען הצעת רכישה..."
      render={(snapshot, onSend, enabled) => {
        const savedReceipt = snapshot.receipt
          ? {
              purchaseId: snapshot.receipt.purchaseId,
              status: snapshot.receipt.status,
              seasonId: snapshot.receipt.seasonId ?? null,
            }
          : receipt;
        const saved = savedReceipt !== null;
        // Post-commit copy derives from the receipt itself: nothing in the
        // card may claim "not saved" once the confirmation committed.
        const savedHe =
          savedReceipt &&
          (savedReceipt.status === PurchaseStatus.Active
            ? "פעילה"
            : "טיוטה");
        const savedCard = savedReceipt
          ? {
              eyebrow: `רכישה ${savedHe} · נשמרה באישור הסופי`,
              status: `נשמרה רכישה ${savedHe} מספר ${savedReceipt.purchaseId}`,
              note: "הרכישה נשמרה באישור הסופי. ההצעה והשיחה נשארות לקריאה בלבד.",
            }
          : undefined;
        return (
          <>
            {saved ? (
              <>
                <SavedNoticeEffect
                  onceKey={`purchase-${id}-${savedReceipt.purchaseId}`}
                  seasonId={savedReceipt.seasonId}
                  status={
                    savedReceipt.status === PurchaseStatus.Active
                      ? "active"
                      : savedReceipt.status === PurchaseStatus.Draft
                        ? "draft"
                        : null
                  }
                />
                <p role="status" className="customer-status">
                {savedReceipt.status === PurchaseStatus.Active
                  ? `נשמרה רכישה פעילה מספר ${savedReceipt.purchaseId}.`
                  : `נשמרה טיוטת רכישה מספר ${savedReceipt.purchaseId}. אפשר להפעיל אותה במסך הרכישות עם קליטת הסחורה.`}
              </p>
              </>
            ) : (
              <div className="lane-confirm">
                {/* Same styled control as the regular purchase form. */}
                <span className="field-label">סטטוס רכישה</span>
                <div
                  className="type-picker"
                  role="radiogroup"
                  aria-label="סטטוס רכישה"
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={status === "draft"}
                    className={status === "draft" ? "active" : ""}
                    onClick={() => setStatus("draft")}
                  >
                    טיוטה
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={status === "active"}
                    className={status === "active" ? "active" : ""}
                    onClick={() => setStatus("active")}
                  >
                    פעילה
                  </button>
                </div>
                <button
                  type="button"
                  disabled={!snapshot.preview.readyForReview || confirming}
                  onClick={async () => {
                    setConfirming(true);
                    setConfirmError("");
                    try {
                      const { receipt: r } = await confirmPurchaseProposal(
                        id,
                        status,
                      );
                      setReceipt({
                        purchaseId: r.purchaseId,
                        status: r.status,
                        seasonId: r.seasonId ?? null,
                      });
                      notifySavedOnce(
                        `purchase-${id}-${r.purchaseId}`,
                        r.seasonId ?? null,
                        r.status === PurchaseStatus.Active
                          ? "active"
                          : r.status === PurchaseStatus.Draft
                            ? "draft"
                            : null,
                      );
                    } catch (e) {
                      setConfirmError(
                        e instanceof AssistantApiError
                          ? e.message
                          : "האישור הסופי נכשל. לא נשמרה רכישה, אפשר לנסות שוב.",
                      );
                    } finally {
                      setConfirming(false);
                    }
                  }}
                >
                  {confirming
                    ? "שומר..."
                    : `אישור סופי ושמירת רכישה ${statusLabel(status)}`}
                </button>
                {confirmError && <p role="alert">{confirmError}</p>}
              </div>
            )}
            <PurchaseProposalReview
              preview={snapshot.preview}
              saved={savedCard}
              messages={snapshot.messages.map((m) => ({
                role: m.role,
                text: m.content,
              }))}
              onSend={onSend}
              enabled={enabled && !saved}
            />
          </>
        );
      }}
    />
  );
}
