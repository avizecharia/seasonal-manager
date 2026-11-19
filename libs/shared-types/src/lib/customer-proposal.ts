import type { CreateCustomerInput } from "./domain";
import type { AssistantMessage } from "./assistant";
type Fields = Pick<CreateCustomerInput, "name" | "phone" | "email">;
export interface CustomerProposal {
  version: 1;
  id: string;
  ownerId: number;
  conversationId: number;
  revision: number;
  fields: Partial<Fields>;
  cancelled: boolean;
}
export interface CustomerProposalCatalogRow {
  ownerId: number;
  name: string;
  archived: boolean;
}
export interface CustomerProposalPreview {
  revision: number;
  fields: Partial<Fields>;
  readyForReview: boolean;
  saved: boolean;
  saveAvailable: boolean;
  issues: ("missing_name" | "duplicate_name" | "cancelled")[];
  question: string | null;
}
export interface CustomerProposalSnapshot {
  preview: CustomerProposalPreview;
  messages: AssistantMessage[];
  save?: import('./customer-confirmation').CustomerSaveRecovery;
}
/** fake_fixed_syntax_no_save: fixed lines, no model. free_language_dev_fake_no_save: an external language model reads the message (dev, fake data, no save). */
export type CustomerProposalMode = "fake_fixed_syntax_no_save" | "free_language_dev_fake_no_save";
/** none: no interpreter. local_mock: interpreter active with NO external call (test/mock). external_live: the managed transport sends the message to the external model. */
export type CustomerProposalTransport = "none" | "local_mock" | "external_live";
export interface CustomerProposalStatus { enabled: boolean; available: boolean; mode: CustomerProposalMode; transport?: CustomerProposalTransport; }
