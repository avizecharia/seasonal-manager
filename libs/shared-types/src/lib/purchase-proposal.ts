/**
 * Purchase chat-proposal types. Pure contract only: no persistence, no save call.
 * A purchase proposal is staged for review and is persisted (by the adapter, at the
 * user's explicit final confirmation) together with any inline new-supplier review -
 * never line-by-line and never from a typed "כן"/"שמור" in the chat.
 *
 * Money: this layer consumes the canonical price contract; it defines no formulas.
 * A line carries exactly one cost basis:
 *   - unitCost (per item, existing form basis), or
 *   - boxPriceCents (exact integer cents per box, the contract's exact basis).
 * The preview mirrors the contract's per-line amount:
 *   lineAmount = boxCount * COALESCE(boxPriceCents, round(itemsPerBox * unitCost * 100))
 * Canonical persistence-time computation stays in the money owner's module/SQL.
 */
import { PurchaseStatus, type GoodsType } from "./domain";

export interface PurchaseProposalLine {
  productId: number;
  boxCount: number;
  itemsPerBox: number;
  unitCost: number | null;
  boxPriceCents: number | null;
}

/** Inline new-supplier staging: the purchase review references it, nothing is saved
 * until the final purchase confirmation (separate entity review, single commit). */
export interface PurchaseNewSupplierRef {
  name: string;
  phone?: string;
  email?: string;
}

export interface ChatPurchaseProposal {
  version: 1;
  id: string;
  ownerId: number;
  conversationId: number;
  revision: number;
  seasonId: number | null;
  supplierId: number | null;
  newSupplier: PurchaseNewSupplierRef | null;
  type: GoodsType | null;
  consignmentPercent: number | null;
  lines: PurchaseProposalLine[];
  pending: {
    slot: "season" | "supplier" | "type" | "lines" | "request";
    text: string;
  } | null;
  cancelled: boolean;
}

export interface PurchaseProductCatalogRow {
  id: number;
  ownerId: number;
  name: string;
  archived: boolean;
}
export interface PurchaseSupplierCatalogRow {
  id: number;
  ownerId: number;
  name: string;
  archived: boolean;
}
export interface PurchaseSeasonCatalogRow {
  id: number;
  ownerId: number;
  name: string;
}

export interface PurchaseProposalPreviewLine {
  product: string;
  boxCount: number;
  itemsPerBox: number;
  items: number;
  /** Exact integer cents per box when the exact basis is used. */
  boxPriceCents: number | null;
  unitCost: number | null;
  /** Line total in integer cents; null only when a required basis is missing. */
  amountCents: number | null;
}

export interface PurchaseProposalPreview {
  revision: number;
  season: string | null;
  supplier: string | null;
  newSupplierName: string | null;
  type: GoodsType | null;
  consignmentPercent: number | null;
  lines: PurchaseProposalPreviewLine[];
  /** Sum of line amounts in integer cents; null when any line lacks an amount. */
  totalCents: number | null;
  readyForReview: boolean;
  /** Always false in the pure layer. Review-only: this stage never saves. */
  saved: boolean;
  issues: string[];
  question: string | null;
  cancelled: boolean;
}

/** Durable receipt of a confirmed purchase lane, as stored by the commit step. */
export interface PurchaseLaneReceipt {
  fingerprint: string;
  ownerId: number;
  conversationId: number;
  draftId: string;
  revision: number;
  effect: string;
  supplierId: number | null;
  purchaseId: number;
  totalCents: number | null;
  /** The status the reviewer chose at confirmation (טיוטה/פעילה). */
  status: PurchaseStatus;
  createdAt: number;
  /** The season the purchase committed into, pinned by the server at commit time.
   * Optional: receipts stored before this field existed have no season. */
  seasonId?: number;
}

/** Request-path snapshot: the review card, its chat history, and the receipt
 * once the explicit confirmation committed (null while nothing is saved). */
export interface PurchaseProposalSnapshot {
  preview: PurchaseProposalPreview;
  messages: import("./assistant").AssistantMessage[];
  receipt: PurchaseLaneReceipt | null;
}

