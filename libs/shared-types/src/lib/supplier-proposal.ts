import type { CreateSupplierInput } from "./domain";

/** Supplier chat-proposal contract. Mirrors the customer-proposal shape on the generic core. */
export interface SupplierProposal {
  version: 1;
  id: string;
  ownerId: number;
  conversationId: number;
  revision: number;
  fields: Partial<Pick<CreateSupplierInput, "name" | "phone" | "email">>;
  cancelled: boolean;
}
export interface SupplierProposalCatalogRow {
  ownerId: number;
  name: string;
  archived: boolean;
}
export type SupplierProposalIssue = "cancelled" | "missing_name" | "duplicate_name";
export interface SupplierProposalPreview {
  revision: number;
  fields: SupplierProposal["fields"];
  readyForReview: boolean;
  saved: boolean;
  saveAvailable: boolean;
  issues: SupplierProposalIssue[];
  question: string | null;
}

/** Request-path snapshot: the review card plus its chat history. */
export interface SupplierProposalSnapshot {
  preview: SupplierProposalPreview;
  messages: import("./assistant").AssistantMessage[];
}
