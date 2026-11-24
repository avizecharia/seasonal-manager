/**
 * Purchase atomic commit executor: storage-agnostic.
 * Applies the reviewed preflight manifest's effect (create purchase, or create
 * supplier + purchase together) and its receipt inside ONE store transaction:
 * either everything is visible or nothing is ("כמו promise.all" - cancel or
 * failure saves nothing). Recovery and idempotent replay are keyed by
 * (owner, conversation, draft) and pinned to the manifest fingerprint, so a
 * retried confirmation after a crash returns the original receipt instead of
 * double-creating.
 *
 * The publisher adapts this to the real TypeORM transaction and the purchase
 * storage row (migration owned by the migrations lane). This module owns no
 * money formula: it only carries the manifest's integer-cents amounts through.
 */
import type {
  PurchaseManifestLine,
  PurchasePreflightManifest,
} from "./Assistant.purchase-manifest";

export interface PurchaseCommitReceipt {
  fingerprint: string;
  ownerId: number;
  conversationId: number;
  draftId: string;
  revision: number;
  effect: PurchasePreflightManifest["effect"];
  supplierId: number | null;
  purchaseId: number;
  totalCents: number | null;
  /** The reviewed status choice, pinned into the receipt with the manifest. */
  status: PurchasePreflightManifest["status"];
  /** The season the purchase committed into, pinned from the reviewed manifest.
   * Optional: receipts stored before this field existed have no season. */
  seasonId?: number;
}

/** Minimal atomic store contract. `transaction` must be all-or-nothing. */
export interface PurchaseCommitStore {
  transaction<T>(fn: (tx: PurchaseCommitTx) => Promise<T>): Promise<T>;
  findReceipt(
    ownerId: number,
    conversationId: number,
    draftId: string,
  ): Promise<PurchaseCommitReceipt | undefined>;
}
export interface PurchaseCommitTx {
  insertSupplier(ref: {
    name: string;
    phone?: string;
    email?: string;
  }): Promise<number>;
  insertPurchase(input: {
    seasonId: number;
    supplierId: number;
    type: PurchasePreflightManifest["type"];
    consignmentPercent: number | null;
    status: PurchasePreflightManifest["status"];
  }): Promise<number>;
  insertLines(
    purchaseId: number,
    lines: readonly PurchaseManifestLine[],
  ): Promise<void>;
  putReceipt(receipt: PurchaseCommitReceipt): Promise<void>;
}

function fail(reason: string): never {
  throw new Error(reason);
}

/** Commit a reviewed manifest atomically. Safe to retry with the same manifest. */
export async function commitPurchaseManifest(
  manifest: PurchasePreflightManifest,
  store: PurchaseCommitStore,
): Promise<PurchaseCommitReceipt> {
  if (!manifest || manifest.version !== 1) fail("invalid_manifest");
  return store.transaction(async (tx) => {
    const existing = await store.findReceipt(
      manifest.ownerId,
      manifest.conversationId,
      manifest.draftId,
    );
    if (existing) {
      // Idempotent replay only for the exact same reviewed manifest.
      if (existing.fingerprint !== manifest.fingerprint)
        fail("conflicting_receipt_for_draft");
      return existing;
    }
    let supplierId: number | null = manifest.supplier?.id ?? null;
    if (manifest.newSupplier) {
      if (supplierId !== null) fail("supplier_xor_new_supplier");
      supplierId = await tx.insertSupplier(manifest.newSupplier);
    }
    if (supplierId === null) fail("supplier_required");
    const purchaseId = await tx.insertPurchase({
      seasonId: manifest.season.id,
      supplierId,
      type: manifest.type,
      consignmentPercent: manifest.consignmentPercent,
      status: manifest.status,
    });
    await tx.insertLines(purchaseId, manifest.lines);
    const receipt: PurchaseCommitReceipt = {
      fingerprint: manifest.fingerprint,
      ownerId: manifest.ownerId,
      conversationId: manifest.conversationId,
      draftId: manifest.draftId,
      revision: manifest.revision,
      effect: manifest.effect,
      supplierId,
      purchaseId,
      totalCents: manifest.totalCents,
      status: manifest.status,
      seasonId: manifest.season.id,
    };
    await tx.putReceipt(receipt);
    return receipt;
  });
}

/** Post-crash recovery: the receipt is the only record of what happened. */
export async function recoverPurchaseCommit(
  store: PurchaseCommitStore,
  ownerId: number,
  conversationId: number,
  draftId: string,
): Promise<{ receipt: PurchaseCommitReceipt } | { pending: false }> {
  const receipt = await store.findReceipt(ownerId, conversationId, draftId);
  return receipt ? { receipt } : { pending: false };
}

