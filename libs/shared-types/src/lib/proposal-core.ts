/**
 * Generic proposal primitives shared by the chat proposal lanes (supplier, purchase, ...).
 * Types only. The existing customer/order lanes keep their current modules unchanged;
 * they may adopt this core later with explicit approval.
 */
export interface ProposalContext {
  ownerId: number;
  conversationId: number;
  draftId: string;
  currentSeasonId?: number;
}
export interface ProposalTurnInput {
  content: string;
  clientMessageId: string;
  expectedRevision: number;
}
export interface ConfirmationHandle {
  confirmationId: string;
  fingerprint: string;
  expiresAt: number;
}
export interface ProposalIssue {
  code: string;
  message: string;
}
export type ProposalSaveMode = "disabled" | "local_confirmation" | "managed_dev_confirmation";
