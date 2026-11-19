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
  saved: false;
  saveAvailable: false;
  issues: ("missing_name" | "duplicate_name" | "cancelled")[];
  question: string | null;
}
export interface CustomerProposalSnapshot {
  preview: CustomerProposalPreview;
  messages: AssistantMessage[];
}
export interface CustomerProposalStatus { enabled: boolean; available: boolean; mode: "fake_fixed_syntax_no_save"; }
