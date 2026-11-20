import { useState } from "react";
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
 * explicit final confirmation - the lane's only save path. A confirmed
 * purchase is created as a draft and activated on goods arrival.
 */
export function DurablePurchaseProposal({ id }: { id: number }) {
  const [confirming, setConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState("");
  const [receipt, setReceipt] = useState<string | null>(null);

  return (
    <DurableLane
      id={id}
      enabled
      fetchSnapshot={fetchPurchaseProposal}
      sendTurn={sendPurchaseProposal}
      staleCode="purchase_proposal_stale"
      loadingLabel="טוען הצעת רכישה..."
      render={(snapshot, onSend, enabled) => {
        const saved = snapshot.receipt !== null || receipt !== null;
        return (
          <>
            {saved ? (
              <p role="status" className="customer-status">
                נשמרה טיוטת רכישה
                {snapshot.receipt
                  ? ` מספר ${snapshot.receipt.purchaseId}`
                  : ""}
                . אפשר להפעיל אותה במסך הרכישות עם קליטת הסחורה.
              </p>
            ) : (
              <div className="lane-confirm">
                <button
                  type="button"
                  disabled={!snapshot.preview.readyForReview || confirming}
                  onClick={async () => {
                    setConfirming(true);
                    setConfirmError("");
                    try {
                      const { receipt: r } = await confirmPurchaseProposal(id);
                      setReceipt(String(r.purchaseId));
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
                  {confirming ? "שומר..." : "אישור סופי ושמירת טיוטת רכישה"}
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
