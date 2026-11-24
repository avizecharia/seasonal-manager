/**
 * Purchase atomic commit - all-or-nothing, idempotency and crash-recovery tests
 * against an in-memory transactional fake store. The fake snapshots its state at
 * transaction start and discards it on any throw, mirroring a real DB
 * transaction's guarantee. No service, DAL, model or real persistence.
 */
import { GoodsType, PurchaseStatus } from "@seasonal-manager/shared-types";
import {
  buildPurchaseManifest,
  type PurchasePreflightManifest,
} from "./Assistant.purchase-manifest";
import {
  commitPurchaseManifest,
  recoverPurchaseCommit,
  type PurchaseCommitReceipt,
  type PurchaseCommitStore,
  type PurchaseCommitTx,
} from "./Assistant.purchase-commit";

/** In-memory all-or-nothing store for evidence. Counts every write. */
class FakeStore implements PurchaseCommitStore {
  suppliers = new Map<number, { name: string; phone?: string; email?: string }>();
  purchases = new Map<number, Record<string, unknown>>();
  lines = new Map<number, unknown[]>();
  receipts = new Map<string, PurchaseCommitReceipt>();
  counts = { suppliers: 0, purchases: 0, lines: 0, receipts: 0 };
  failAt: "insertSupplier" | "insertPurchase" | "insertLines" | "putReceipt" | null =
    null;
  private nextId = 1000;
  async transaction<T>(fn: (tx: PurchaseCommitTx) => Promise<T>): Promise<T> {
    const snapshot = {
      suppliers: new Map(this.suppliers),
      purchases: new Map(this.purchases),
      lines: new Map(this.lines),
      receipts: new Map(this.receipts),
      nextId: this.nextId,
    };
    const tx: PurchaseCommitTx = {
      insertSupplier: async (ref) => {
        if (this.failAt === "insertSupplier") throw new Error("injected_failure");
        const id = ++this.nextId;
        this.suppliers.set(id, ref);
        this.counts.suppliers++;
        return id;
      },
      insertPurchase: async (input) => {
        if (this.failAt === "insertPurchase") throw new Error("injected_failure");
        const id = ++this.nextId;
        this.purchases.set(id, input);
        this.counts.purchases++;
        return id;
      },
      insertLines: async (purchaseId, lines) => {
        if (this.failAt === "insertLines") throw new Error("injected_failure");
        this.lines.set(purchaseId, [...lines]);
        this.counts.lines++;
      },
      putReceipt: async (receipt) => {
        if (this.failAt === "putReceipt") throw new Error("injected_failure");
        this.receipts.set(
          `${receipt.ownerId}:${receipt.conversationId}:${receipt.draftId}`,
          receipt,
        );
        this.counts.receipts++;
      },
    };
    try {
      return await fn(tx);
    } catch (e) {
      this.suppliers = snapshot.suppliers;
      this.purchases = snapshot.purchases;
      this.lines = snapshot.lines;
      this.receipts = snapshot.receipts;
      this.nextId = snapshot.nextId;
      throw e;
    }
  }
  async findReceipt(ownerId: number, conversationId: number, draftId: string) {
    return this.receipts.get(`${ownerId}:${conversationId}:${draftId}`);
  }
}

const manifest = (
  overrides: Partial<Parameters<typeof buildPurchaseManifest>[0]> = {},
): PurchasePreflightManifest =>
  buildPurchaseManifest({
    ownerId: 11,
    conversationId: 77,
    draftId: "purchase-draft-1",
    revision: 3,
    season: { id: 5, name: "קיץ 2026" },
    supplier: { id: 31, name: "משה כהן" },
    newSupplier: null,
    type: GoodsType.Regular,
    consignmentPercent: null,
    status: PurchaseStatus.Active,
    lines: [
      {
        productId: 41,
        product: "עגבניה",
        boxCount: 100,
        itemsPerBox: 20,
        unitCost: null,
        boxPriceCents: 9742,
      },
      {
        productId: 42,
        product: "מלפפון",
        boxCount: 10,
        itemsPerBox: 20,
        unitCost: 3.5,
        boxPriceCents: null,
      },
    ],
    ...overrides,
  });

describe("Assistant.purchase-commit (שמירה אטומית באישור האחרון בלבד)", () => {
  it("מאושר סופי: ספק קיים - רכישה ושורות נשמרים ביחד, קבלה תואמת טביעת אצבע", async () => {
    const store = new FakeStore();
    const m = manifest();
    const receipt = await commitPurchaseManifest(m, store);
    expect(receipt.fingerprint).toBe(m.fingerprint);
    // The receipt pins the season the purchase committed into, so a late
    // notification can never be attributed to the currently selected season.
    expect(receipt.seasonId).toBe(5);
    expect(receipt.supplierId).toBe(31);
    expect(receipt.totalCents).toBe(974200 + 70000);
    expect(store.purchases.size).toBe(1);
    expect(store.lines.get(receipt.purchaseId)).toHaveLength(2);
    expect(store.suppliers.size).toBe(0);
  });

  it("ספק חדש ורכישה נשמרים באותה טרנזקציה, לא בנפרד", async () => {
    const store = new FakeStore();
    const m = manifest({
      supplier: null,
      newSupplier: { name: "דוד לוי", phone: "050-1234567" },
    });
    const receipt = await commitPurchaseManifest(m, store);
    expect(receipt.effect).toBe("create_supplier_and_purchase");
    expect(store.suppliers.size).toBe(1);
    expect(store.purchases.size).toBe(1);
    const purchase = store.purchases.get(receipt.purchaseId) as {
      supplierId: number;
    };
    expect(purchase.supplierId).toBe(receipt.supplierId);
    expect(receipt.supplierId).not.toBe(31);
  });

  it.each([
    ["insertSupplier", { supplier: null, newSupplier: { name: "דוד לוי" } }],
    ["insertPurchase", {}],
    ["insertLines", {}],
    ["putReceipt", {}],
  ] as const)(
    "כשל ב-%s: לא נשמר כלום - לא ספק, לא רכישה, לא שורות, לא קבלה",
    async (failAt, overrides) => {
      const store = new FakeStore();
      store.failAt = failAt;
      await expect(
        commitPurchaseManifest(manifest(overrides), store),
      ).rejects.toThrow("injected_failure");
      expect(store.suppliers.size).toBe(0);
      expect(store.purchases.size).toBe(0);
      expect(store.lines.size).toBe(0);
      expect(store.receipts.size).toBe(0);
      const recovered = await recoverPurchaseCommit(store, 11, 77, "purchase-draft-1");
      expect(recovered).toEqual({ pending: false });
    },
  );

  it("ניסיון חוזר עם אותה הצעה מחזיר את אותה קבלה בלי שכפול", async () => {
    const store = new FakeStore();
    const m = manifest({
      supplier: null,
      newSupplier: { name: "דוד לוי" },
    });
    const first = await commitPurchaseManifest(m, store);
    const second = await commitPurchaseManifest(m, store);
    expect(second).toEqual(first);
    expect(store.suppliers.size).toBe(1);
    expect(store.purchases.size).toBe(1);
    expect(store.receipts.size).toBe(1);
  });

  it("ניסיון חוזר עם הצעה ששונתה (טביעת אצבע אחרת) נדחה בלי כתיבה", async () => {
    const store = new FakeStore();
    await commitPurchaseManifest(manifest(), store);
    await expect(
      commitPurchaseManifest(manifest({ revision: 4 }), store),
    ).rejects.toThrow("conflicting_receipt_for_draft");
    expect(store.purchases.size).toBe(1);
  });

  it("התאוששות אחרי קריסה: קריסה לפני הקבלה לא משאירה דבר, וניסיון חוזר מצליח", async () => {
    const store = new FakeStore();
    store.failAt = "putReceipt"; // crash after effects, before the receipt
    const m = manifest();
    await expect(commitPurchaseManifest(m, store)).rejects.toThrow(
      "injected_failure",
    );
    expect(await recoverPurchaseCommit(store, 11, 77, "purchase-draft-1")).toEqual({
      pending: false,
    });
    expect(store.purchases.size).toBe(0);
    store.failAt = null;
    const receipt = await commitPurchaseManifest(m, store);
    expect(receipt.fingerprint).toBe(m.fingerprint);
    expect(await recoverPurchaseCommit(store, 11, 77, "purchase-draft-1")).toEqual({
      receipt,
    });
    expect(store.purchases.size).toBe(1);
  });
});

