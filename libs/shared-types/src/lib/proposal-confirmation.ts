export type ProposalSaveAction = "draft" | "active";
export interface ProposalSaveReview {
  confirmationId: string;
  fingerprint: string;
  revision: number;
  expiresAt: number;
  action: ProposalSaveAction;
  season: string;
  customer: string;
  lines: {
    product: string;
    supplier: string;
    grade: string;
    cartons: number;
    unitsPerCarton: number;
    unitPrice: number;
    total: number;
  }[];
  total: number;
}
export interface ProposalSaveReceipt {
  id: string;
  action: ProposalSaveAction;
  total: number;
  /** The season the save committed into, pinned by the server at commit time.
   * Optional: receipts stored before this field existed have no season. */
  seasonId?: number;
}
export interface ProposalSaveTarget {
  receipt: ProposalSaveReceipt;
  saleId?: number;
  seasonId?: number;
  state: "editable" | "cancelled" | "unavailable";
}

