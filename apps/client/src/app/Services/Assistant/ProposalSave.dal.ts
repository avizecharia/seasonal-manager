import type {
  ProposalSaveReview,
  ProposalSaveReceipt,
  ProposalSaveTarget,
} from "@seasonal-manager/shared-types";
import { ReviewInvalid } from "../../Components/Assistant/OrderCommitReview";
import type { RecoverableReviewAdapter } from "../../Components/Assistant/RecoveredOrderCommitReview";
async function request<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(
    "/api/assistant/proposal-save/" + path,
    body === undefined
      ? undefined
      : {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-proposal-request": "1",
          },
          body: JSON.stringify(body),
        },
  );
  if (r.status === 409) throw new ReviewInvalid();
  if (!r.ok) throw Error("proposal_save_unavailable");
  return r.json();
}
export const proposalSaveStatus = () =>
  request<{ available: boolean; enabled: boolean; mode: "managed_fake_only" }>(
    "status",
  );
export const proposalSaveAdapter = (
  id: number,
  open: (target: ProposalSaveTarget) => void,
  canReview = true,
): RecoverableReviewAdapter => ({
  canReview,
  review: (action, revision) =>
    request<ProposalSaveReview>(`${id}/review`, { action, revision }),
  commit: (confirmationId, fingerprint) =>
    request<ProposalSaveReceipt>(`${id}/commit`, {
      confirmationId,
      fingerprint,
    }),
  recover: () =>
    request<{ receipt?: ProposalSaveReceipt }>(`${id}/recover`, {}),
  openOrder: async () =>
    open(await request<ProposalSaveTarget>(`${id}/saved-order`)),
});
