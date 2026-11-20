import {
  fetchSupplierProposal,
  sendSupplierProposal,
} from "../../Services/Assistant/Assistant.dal";
import { DurableLane } from "./DurableLane";
import { SupplierProposalReview } from "./SupplierProposalReview";

/** Supplier lane container: review-only chat staging. */
export function DurableSupplierProposal({ id }: { id: number }) {
  return (
    <DurableLane
      id={id}
      enabled
      fetchSnapshot={fetchSupplierProposal}
      sendTurn={sendSupplierProposal}
      staleCode="supplier_proposal_stale"
      loadingLabel="טוען הצעת ספק..."
      render={(snapshot, onSend, enabled) => (
        <SupplierProposalReview
          preview={snapshot.preview}
          messages={snapshot.messages.map((m) => ({
            role: m.role,
            text: m.content,
          }))}
          onSend={onSend}
          enabled={enabled}
        />
      )}
    />
  );
}
