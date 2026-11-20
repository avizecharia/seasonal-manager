/**
 * Preview-vs-commit parity: the amounts the user reviews in the proposal preview
 * must equal the amounts the manifest signs and the commit persists, line by
 * line and in total, on both price bases. When the money owner's canonical
 * helper lands (P1), both sides consume it and this parity test keeps pinning
 * the contract - including exact integer cents on the per-unit basis.
 */
import {
  GoodsType,
  PurchaseStatus,
  type ProposalContext,
} from "@seasonal-manager/shared-types";
import {
  applyPurchaseProposalInterpretation,
  newPurchaseProposal,
  type PurchaseProposalCatalog,
} from "./Assistant.purchase-proposal";
import { fakePurchaseInterpreter } from "./Assistant.purchase-fake";
import {
  buildPurchaseManifest,
  type PurchaseManifestLineInput,
} from "./Assistant.purchase-manifest";

const ctx: ProposalContext = {
  ownerId: 11,
  conversationId: 77,
  draftId: "purchase-draft-1",
  currentSeasonId: 5,
};
const catalog: PurchaseProposalCatalog = {
  seasons: [{ id: 5, ownerId: 11, name: "קיץ 2026" }],
  suppliers: [{ id: 31, ownerId: 11, name: "משה כהן", archived: false }],
  products: [
    { id: 41, ownerId: 11, name: "עגבניה", archived: false },
    { id: 42, ownerId: 11, name: "מלפפון", archived: false },
  ],
};

describe("parity: תצוגת בדיקה מול מניפסט/שמירה", () => {
  it("סכומי שורות וסכום כולל זהים בין התצוגה למניפסט, בשני בסיסי המחיר", () => {
    const text =
      "ספק: משה כהן\nסוג: רגיל\n" +
      "שורה: עגבניה | 100 | 20 | מחיר קרטון 97.42\n" +
      "שורה: מלפפון | 7 | 13 | מחיר 2.75";
    const r = applyPurchaseProposalInterpretation(
      newPurchaseProposal(ctx),
      fakePurchaseInterpreter(text),
      text,
      0,
      ctx,
      catalog,
    );
    expect(r.outcome).toBe("updated");
    expect(r.preview.readyForReview).toBe(true);
    const lineInputs: PurchaseManifestLineInput[] = r.state.lines.map((l) => ({
      productId: l.productId,
      product:
        catalog.products.find((p) => p.id === l.productId)?.name ?? "?",
      boxCount: l.boxCount,
      itemsPerBox: l.itemsPerBox,
      unitCost: l.unitCost,
      boxPriceCents: l.boxPriceCents,
    }));
    const m = buildPurchaseManifest({
      ownerId: ctx.ownerId,
      conversationId: ctx.conversationId,
      draftId: ctx.draftId,
      revision: r.state.revision,
      season: { id: 5, name: "קיץ 2026" },
      supplier: { id: 31, name: "משה כהן" },
      newSupplier: null,
      type: GoodsType.Regular,
      consignmentPercent: null,
      status: PurchaseStatus.Active,
      lines: lineInputs,
    });
    expect(m.lines.map((l) => l.amountCents)).toEqual(
      r.preview.lines.map((l) => l.amountCents),
    );
    expect(m.lines.map((l) => l.priceMode)).toEqual([
      "per_box_exact",
      "per_unit",
    ]);
    expect(m.totalCents).toBe(r.preview.totalCents);
    // Exact arithmetic pinned: 9742*100 + 13*275*7 (canonical per-unit agorot)
    expect(m.totalCents).toBe(974200 + 25025);
  });

  it("מחיר ליחידה עם יותר משתי ספרות עשרוניות נדחה בשתי השכבות - לא מעוגל בשקט", () => {
    // The canonical helper itself rounds to per-unit agorot (its own edge,
    // pinned in the money owner's tests). The proposal layers must never let a
    // >2-decimal user price reach it: the reducer flags it and the manifest
    // builder throws, so no user price is ever rounded silently.
    const r = applyPurchaseProposalInterpretation(
      newPurchaseProposal(ctx),
      fakePurchaseInterpreter(
        "ספק: משה כהן\nסוג: רגיל\nשורה: עגבניה | 2 | 13 | מחיר 3.333",
      ),
      "ספק: משה כהן\nסוג: רגיל\nשורה: עגבניה | 2 | 13 | מחיר 3.333",
      0,
      ctx,
      catalog,
    );
    expect(r.outcome).not.toBe("updated");
    expect(r.state.lines).toEqual([]);
    expect(() =>
      buildPurchaseManifest({
        ownerId: ctx.ownerId,
        conversationId: ctx.conversationId,
        draftId: ctx.draftId,
        revision: 1,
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
            boxCount: 2,
            itemsPerBox: 13,
            unitCost: 3.333,
            boxPriceCents: null,
          },
        ],
      }),
    ).toThrow("line_1_unit_cost_invalid");
  });
});
