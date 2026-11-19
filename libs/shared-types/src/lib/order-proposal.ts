export interface OrderProposalLine {
  packId: number;
  cartons: number;
}
export interface ChatOrderProposal {
  version: 1;
  id: string;
  ownerId: number;
  conversationId: number;
  revision: number;
  seasonId: number | null;
  customerId: number | null;
  lines: OrderProposalLine[];
  pending: {
    slot: "season" | "customer" | "lines" | "request";
    text: string;
  } | null;
  cancelled: boolean;
  provenance: {
    season: "message" | null;
    customer: "message" | null;
    lines: "message" | null;
  };
}
export interface OrderProposalPreview {
  revision: number;
  season: string | null;
  customer: string | null;
  lines: {
    product: string;
    supplier: string;
    grade: string;
    cartons: number;
    unitsPerCarton: number;
    units: number;
    unitPrice: number;
    total: number;
    availableCartons: number;
  }[];
  issues: string[];
  total: number | null;
  cancelled: boolean;
}

export interface ProposalSnapshot { preview:OrderProposalPreview; messages:import('./assistant').AssistantMessage[] }
export interface SendProposalInput {content:string;clientMessageId:string;expectedRevision:number}
