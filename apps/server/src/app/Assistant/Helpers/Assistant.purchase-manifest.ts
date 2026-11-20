/**
 * Purchase chat preflight manifest: pure builder + fingerprint.
 * The manifest is what the user reviews and what the atomic commit echoes back as
 * its receipt. This module owns no money formula: per the canonical price contract
 * each line carries priceMode ("per_unit" existing basis, or "per_box" with
 * integer boxPriceCents), and amountCents mirrors the contract's
 * boxCount * COALESCE(boxPriceCents, round(itemsPerBox * unitCost * 100)).
 * Persistence-time computation stays in the money owner's SQL.
 *
 * Storage note: the DB-backed loader (assistant_purchase_proposal row) requires a
 * migration owned by the migrations lane. This pure builder is storage-agnostic;
 * the publisher wires the loader and the single-transaction commit.
 */
import { createHash } from "crypto";
import {
  GoodsType,
  MAX_BOXES_PER_LINE,
  MAX_BOX_PRICE,
  MAX_ITEMS_PER_BOX,
  MAX_LINES,
  PurchaseStatus,
  purchaseLineTotalAgorot,
  type PriceMode,
} from "@seasonal-manager/shared-types";
import { exactToAgora } from "./Assistant.purchase-proposal";

export interface PurchaseManifestLineInput {
  productId: number;
  product: string;
  boxCount: number;
  itemsPerBox: number;
  unitCost: number | null;
  boxPriceCents: number | null;
}
export interface PurchaseManifestInput {
  ownerId: number;
  conversationId: number;
  draftId: string;
  revision: number;
  season: { id: number; name: string };
  supplier: { id: number; name: string } | null;
  newSupplier: { name: string; phone?: string; email?: string } | null;
  type: GoodsType;
  consignmentPercent: number | null;
  status: PurchaseStatus.Draft | PurchaseStatus.Active;
  lines: readonly PurchaseManifestLineInput[];
}
export interface PurchaseManifestLine {
  productId: number;
  product: string;
  boxCount: number;
  itemsPerBox: number;
  items: number;
  priceMode: PriceMode;
  unitCost: number | null;
  boxPriceCents: number | null;
  amountCents: number;
}
export interface PurchasePreflightManifest {
  version: 1;
  ownerId: number;
  conversationId: number;
  draftId: string;
  revision: number;
  season: { id: number; name: string };
  supplier: { id: number; name: string } | null;
  newSupplier: { name: string; phone?: string; email?: string } | null;
  type: GoodsType;
  consignmentPercent: number | null;
  status: PurchaseStatus.Draft | PurchaseStatus.Active;
  lines: PurchaseManifestLine[];
  totalCents: number | null;
  /** What the final confirmation does, atomically, in one transaction. */
  effect: "create_purchase" | "create_supplier_and_purchase";
  fingerprint: string;
}

function fail(reason: string): never {
  throw new Error(reason);
}
const fingerprint = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
const positiveId = (x: unknown): x is number =>
  Number.isSafeInteger(x) && (x as number) > 0;
const intIn = (x: unknown, min: number, max: number): x is number =>
  Number.isSafeInteger(x) && (x as number) >= min && (x as number) <= max;
const clean = (s: string) => s.normalize("NFC").trim().replace(/\s+/gu, " ");

export function buildPurchaseManifest(
  input: PurchaseManifestInput,
): PurchasePreflightManifest {
  if (!input || typeof input !== "object") fail("invalid_manifest_input");
  if (!positiveId(input.ownerId) || !positiveId(input.conversationId))
    fail("invalid_manifest_scope");
  if (
    typeof input.draftId !== "string" ||
    !input.draftId.length ||
    input.draftId.length > 100 ||
    !intIn(input.revision, 0, 9999)
  )
    fail("invalid_manifest_scope");
  if (!input.season || !positiveId(input.season.id) || !clean(input.season.name))
    fail("season_required");
  if (input.supplier && input.newSupplier) fail("supplier_xor_new_supplier");
  if (!input.supplier && !input.newSupplier) fail("supplier_required");
  if (input.supplier && (!positiveId(input.supplier.id) || !clean(input.supplier.name)))
    fail("invalid_supplier");
  if (input.newSupplier) {
    const name = clean(input.newSupplier.name ?? "");
    if (name.length < 2 || name.length > 100) fail("invalid_new_supplier_name");
    input = {
      ...input,
      newSupplier: {
        name,
        ...(input.newSupplier.phone ? { phone: clean(input.newSupplier.phone) } : {}),
        ...(input.newSupplier.email ? { email: clean(input.newSupplier.email) } : {}),
      },
    };
  }
  if (![GoodsType.Regular, GoodsType.Consignment].includes(input.type))
    fail("invalid_purchase_type");
  if (input.type === GoodsType.Consignment) {
    if (
      input.consignmentPercent == null ||
      !(input.consignmentPercent > 0) ||
      input.consignmentPercent > 100
    )
      fail("consignment_percent_required");
  } else if (input.consignmentPercent != null) {
    fail("consignment_percent_forbidden");
  }
  if (![PurchaseStatus.Draft, PurchaseStatus.Active].includes(input.status))
    fail("explicit_purchase_status_required");
  if (!Array.isArray(input.lines) || input.lines.length < 1 || input.lines.length > MAX_LINES)
    fail("lines_required");
  const seen = new Set<number>();
  const lines: PurchaseManifestLine[] = input.lines.map((line, i) => {
    if (!line || typeof line !== "object") fail(`line_${i + 1}_invalid`);
    if (!positiveId(line.productId) || !clean(line.product ?? ""))
      fail(`line_${i + 1}_product_invalid`);
    if (seen.has(line.productId)) fail(`line_${i + 1}_duplicate_product`);
    seen.add(line.productId);
    if (!intIn(line.boxCount, 1, MAX_BOXES_PER_LINE))
      fail(`line_${i + 1}_box_count_invalid`);
    if (!intIn(line.itemsPerBox, 1, MAX_ITEMS_PER_BOX))
      fail(`line_${i + 1}_items_per_box_invalid`);
    const hasUnit = line.unitCost != null;
    const hasBox = line.boxPriceCents != null;
    if (hasUnit && hasBox) fail(`line_${i + 1}_basis_xor`);
    if (input.type === GoodsType.Regular && !hasUnit && !hasBox)
      fail(`line_${i + 1}_cost_required`);
    if (input.type === GoodsType.Consignment && (hasUnit || hasBox))
      fail(`line_${i + 1}_consignment_cost_forbidden`);
    let amountCents: number;
    let priceMode: PurchaseManifestLine["priceMode"];
    if (hasBox) {
      if (!intIn(line.boxPriceCents, 1, MAX_BOX_PRICE * 100))
        fail(`line_${i + 1}_box_price_invalid`);
      priceMode = "per_box_exact";
      amountCents = purchaseLineTotalAgorot({
        boxCount: line.boxCount,
        itemCount: line.itemsPerBox,
        unitCost: null,
        boxPriceCents: line.boxPriceCents,
      });
    } else if (hasUnit) {
      if (
        typeof line.unitCost !== "number" ||
        !Number.isFinite(line.unitCost) ||
        line.unitCost < 0 ||
        line.unitCost > 1_000_000 ||
        !exactToAgora(line.unitCost)
      )
        fail(`line_${i + 1}_unit_cost_invalid`);
      priceMode = "per_unit";
      amountCents = purchaseLineTotalAgorot({
        boxCount: line.boxCount,
        itemCount: line.itemsPerBox,
        unitCost: line.unitCost,
        boxPriceCents: null,
      });
    } else {
      priceMode = "per_unit";
      amountCents = 0; // consignment line: no cost basis by rule
    }
    if (!Number.isSafeInteger(amountCents)) fail(`line_${i + 1}_amount_overflow`);
    return {
      productId: line.productId,
      product: clean(line.product),
      boxCount: line.boxCount,
      itemsPerBox: line.itemsPerBox,
      items: line.boxCount * line.itemsPerBox,
      priceMode,
      unitCost: hasUnit ? line.unitCost : null,
      boxPriceCents: hasBox ? line.boxPriceCents : null,
      amountCents,
    };
  });
  const costed = input.type === GoodsType.Regular;
  const totalCents = costed
    ? lines.reduce((sum, line) => sum + line.amountCents, 0)
    : null;
  if (totalCents !== null && !Number.isSafeInteger(totalCents))
    fail("total_overflow");
  const manifest: Omit<PurchasePreflightManifest, "fingerprint"> = {
    version: 1,
    ownerId: input.ownerId,
    conversationId: input.conversationId,
    draftId: input.draftId,
    revision: input.revision,
    season: { id: input.season.id, name: clean(input.season.name) },
    supplier: input.supplier
      ? { id: input.supplier.id, name: clean(input.supplier.name) }
      : null,
    newSupplier: input.newSupplier,
    type: input.type,
    consignmentPercent:
      input.type === GoodsType.Consignment ? input.consignmentPercent : null,
    status: input.status,
    lines,
    totalCents,
    effect: input.newSupplier ? "create_supplier_and_purchase" : "create_purchase",
  };
  return { ...manifest, fingerprint: fingerprint(manifest) };
}

/** Receipt check: the atomic commit echoes the manifest fingerprint it applied. */
export const purchaseReceiptMatches = (
  manifest: PurchasePreflightManifest,
  receiptFingerprint: unknown,
): boolean =>
  typeof receiptFingerprint === "string" &&
  receiptFingerprint === manifest.fingerprint;
