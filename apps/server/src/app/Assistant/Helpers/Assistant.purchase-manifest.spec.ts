/**
 * Purchase preflight manifest - pure builder tests. The manifest is the review
 * artifact and the commit receipt anchor: fingerprint stability and the exact
 * integer-cents basis are pinned here. No service, DAL, model or persistence.
 */
import { GoodsType, PurchaseStatus } from "@seasonal-manager/shared-types";
import {
  buildPurchaseManifest,
  purchaseReceiptMatches,
  type PurchaseManifestInput,
} from "./Assistant.purchase-manifest";

const base: PurchaseManifestInput = {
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
      boxCount: 10,
      itemsPerBox: 20,
      unitCost: 3.5,
      boxPriceCents: null,
    },
  ],
};

describe("Assistant.purchase-manifest (מניפסט רכישה לבדיקה ואישור)", () => {
  it("בונה מניפסט מלא עם אגרות שלמות, אפקט יצירה וטביעת אצבע יציבה", () => {
    const m1 = buildPurchaseManifest(base);
    const m2 = buildPurchaseManifest({ ...base, lines: [...base.lines] });
    expect(m1.lines[0]).toMatchObject({
      priceMode: "per_unit",
      items: 200,
      amountCents: 70000,
    });
    expect(m1.totalCents).toBe(70000);
    expect(m1.effect).toBe("create_purchase");
    expect(m1.fingerprint).toMatch(/^[0-9a-f]{64}$/);
    expect(m1.fingerprint).toBe(m2.fingerprint);
  });

  it("בסיס מדויק לקרטון: 97.42 נשמר כ-9742 אגורות ו-100 קרטונים מדויקים", () => {
    const m = buildPurchaseManifest({
      ...base,
      lines: [
        {
          productId: 41,
          product: "עגבניה",
          boxCount: 100,
          itemsPerBox: 20,
          unitCost: null,
          boxPriceCents: 9742,
        },
      ],
    });
    expect(m.lines[0].priceMode).toBe("per_box_exact");
    expect(m.lines[0].amountCents).toBe(974200);
    expect(m.totalCents).toBe(974200);
  });

  it("טביעת האצבע משתנה כשהבסיס המחיר משתנה (priceMode ובסיס נכנסים לחתימה)", () => {
    const perUnit = buildPurchaseManifest(base);
    const perBox = buildPurchaseManifest({
      ...base,
      lines: [{ ...base.lines[0], unitCost: null, boxPriceCents: 7000 }],
    });
    expect(perBox.lines[0].amountCents).toBe(perUnit.lines[0].amountCents);
    expect(perBox.fingerprint).not.toBe(perUnit.fingerprint);
  });

  it("בסיס כפול באותה שורה נדחה (XOR)", () => {
    expect(() =>
      buildPurchaseManifest({
        ...base,
        lines: [{ ...base.lines[0], boxPriceCents: 7000 }],
      }),
    ).toThrow("line_1_basis_xor");
  });

  it("רכישה רגילה בלי מחיר נדחית; קונסיגנציה עם מחיר נדחית", () => {
    expect(() =>
      buildPurchaseManifest({
        ...base,
        lines: [{ ...base.lines[0], unitCost: null }],
      }),
    ).toThrow("line_1_cost_required");
    expect(() =>
      buildPurchaseManifest({
        ...base,
        type: GoodsType.Consignment,
        consignmentPercent: 25,
      }),
    ).toThrow("line_1_consignment_cost_forbidden");
  });

  it("קונסיגנציה תקינה: אחוז חובה, אין סכום, סטטוס טיוטה", () => {
    const m = buildPurchaseManifest({
      ...base,
      type: GoodsType.Consignment,
      consignmentPercent: 25,
      status: PurchaseStatus.Draft,
      lines: [{ ...base.lines[0], unitCost: null }],
    });
    expect(m.totalCents).toBeNull();
    expect(m.consignmentPercent).toBe(25);
    expect(() =>
      buildPurchaseManifest({
        ...base,
        type: GoodsType.Consignment,
        consignmentPercent: null,
        lines: [{ ...base.lines[0], unitCost: null }],
      }),
    ).toThrow("consignment_percent_required");
    expect(() =>
      buildPurchaseManifest({ ...base, consignmentPercent: 25 }),
    ).toThrow("consignment_percent_forbidden");
  });

  it("ספק חדש משנה את האפקט ליצירה אטומית של ספק ורכישה יחד", () => {
    const m = buildPurchaseManifest({
      ...base,
      supplier: null,
      newSupplier: { name: "דוד לוי", phone: "050-1234567" },
    });
    expect(m.effect).toBe("create_supplier_and_purchase");
    expect(m.supplier).toBeNull();
    expect(m.newSupplier).toEqual({ name: "דוד לוי", phone: "050-1234567" });
  });

  it("ספק קיים וספק חדש יחד נדחים; בלי אף אחד נדחה", () => {
    expect(() =>
      buildPurchaseManifest({
        ...base,
        newSupplier: { name: "דוד לוי" },
      }),
    ).toThrow("supplier_xor_new_supplier");
    expect(() =>
      buildPurchaseManifest({ ...base, supplier: null }),
    ).toThrow("supplier_required");
  });

  it("מוצר כפול בשורות נדחה; שורה מעל התקרה נדחית; בלי שורות נדחה", () => {
    expect(() =>
      buildPurchaseManifest({
        ...base,
        lines: [base.lines[0], { ...base.lines[0] }],
      }),
    ).toThrow("line_2_duplicate_product");
    expect(() =>
      buildPurchaseManifest({
        ...base,
        lines: [{ ...base.lines[0], boxCount: 1001 }],
      }),
    ).toThrow("line_1_box_count_invalid");
    expect(() => buildPurchaseManifest({ ...base, lines: [] })).toThrow(
      "lines_required",
    );
  });

  it("מחיר עם יותר משתי ספרות עשרוניות נדחה - אין עיגול שקט של מחיר משתמש", () => {
    expect(() =>
      buildPurchaseManifest({
        ...base,
        lines: [{ ...base.lines[0], unitCost: 3.333 }],
      }),
    ).toThrow("line_1_unit_cost_invalid");
    expect(() =>
      buildPurchaseManifest({
        ...base,
        lines: [{ ...base.lines[0], unitCost: 3.33 }],
      }),
    ).not.toThrow();
  });

  it("סטטוס חייב להיות בחירה מפורשת של טיוטה או פעילה", () => {
    expect(() =>
      buildPurchaseManifest({
        ...base,
        status: PurchaseStatus.Fulfilled as PurchaseStatus.Active,
      }),
    ).toThrow("explicit_purchase_status_required");
  });

  it("הקבלה תואמת רק את טביעת האצבע של המניפסט שאושר", () => {
    const m = buildPurchaseManifest(base);
    expect(purchaseReceiptMatches(m, m.fingerprint)).toBe(true);
    expect(purchaseReceiptMatches(m, "0".repeat(64))).toBe(false);
    expect(purchaseReceiptMatches(m, null)).toBe(false);
    const other = buildPurchaseManifest({ ...base, revision: 4 });
    expect(purchaseReceiptMatches(m, other.fingerprint)).toBe(false);
  });

  it("שייכות חסרה או זרה נדחית", () => {
    expect(() =>
      buildPurchaseManifest({ ...base, ownerId: 0 }),
    ).toThrow("invalid_manifest_scope");
    expect(() =>
      buildPurchaseManifest({ ...base, revision: -1 }),
    ).toThrow("invalid_manifest_scope");
  });
});
