import { useState } from "react";
import { PurchaseStatus } from "@seasonal-manager/shared-types";
import {
  AssistantApiError,
  confirmPurchaseProposal,
  fetchPurchaseProposal,
  sendPurchaseProposal,
} from "../../Services/Assistant/Assistant.dal";
import { DurableLane } from "./DurableLane";
import { PurchaseProposalReview } from "./PurchaseProposalReview";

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
            }
          : receipt;
        const saved = savedReceipt !== null;
        return (
          <>
            {saved ? (
              <p role="status" className="customer-status">
                {savedReceipt.status === PurchaseStatus.Active
                  ? `נשמרה רכישה פעילה מספר ${savedReceipt.purchaseId}.`
                  : `נשמרה טיוטת רכישה מספר ${savedReceipt.purchaseId}. אפשר להפעיל אותה במסך הרכישות עם קליטת הסחורה.`}
              </p>
            ) : (
              <div className="lane-confirm">
                <fieldset className="lane-confirm-status">
                  <legend>סטטוס הרכישה</legend>
                  <label>
                    <input
                      type="radio"
                      name="purchase-status"
                      value="active"
                      checked={status === "active"}
                      onChange={() => setStatus("active")}
                    />{" "}
                    פעילה
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="purchase-status"
                      value="draft"
                      checked={status === "draft"}
                      onChange={() => setStatus("draft")}
                    />{" "}
                    טיוטה
                  </label>
                </fieldset>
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
                      });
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
