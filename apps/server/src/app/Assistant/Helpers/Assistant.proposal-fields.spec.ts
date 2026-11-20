/**
 * literalMention: narrow grammatical one-letter Hebrew prefix (ל/ב/מ) evidence
 * on exact catalog names. Boundary and negative tests guard the contract:
 * no broad prefix stripping, no fuzzy/substring/paraphrase matching, other
 * prefixes (ה/ו/כ/ש) stay rejected, phone/email keep exact boundaries.
 */
import { literalMention } from "./Assistant.proposal-fields";
import { GoodsType, type ProposalContext } from "@seasonal-manager/shared-types";
import {
  applyPurchaseProposalInterpretation,
  newPurchaseProposal,
  type PurchaseProposalCatalog,
} from "./Assistant.purchase-proposal";
import {
  applySupplierProposalInterpretation,
  newSupplierProposal,
} from "./Assistant.supplier-proposal";

const OWNER = 11;
const ctx: ProposalContext = { ownerId: OWNER, conversationId: 5, draftId: "d" };

describe("literalMention - קידומת דקדוקית צרה ל/ב/מ על שם מדויק מהקטלוג", () => {
  it("מקבל ל/ב/מ בתחילת מילה לפני שם עברי מדויק", () => {
    expect(literalMention("קניתי לספק דמה אתמול", "ספק דמה", "name")).toBe(true);
    expect(literalMention("קניתי בספק דמה אתמול", "ספק דמה", "name")).toBe(true);
    expect(literalMention("קניתי מספק דמה אתמול", "ספק דמה", "name")).toBe(true);
    expect(literalMention("מספק דמה קניתי", "ספק דמה", "name")).toBe(true); // prefix at string start
    expect(literalMention("קניתי ממוצר דמה", "מוצר דמה", "name")).toBe(true); // target itself starts with מ
  });

  it("דורש גבול מילה גם לפני הקידומת וגם אחרי השם", () => {
    expect(literalMention("אבספק דמה", "ספק דמה", "name")).toBe(false); // ב not at word start
    expect(literalMention("מספקים הגדולים", "ספק", "name")).toBe(false); // trailing letters after target
    expect(literalMention("מספק דמהים", "ספק דמה", "name")).toBe(false);
    expect(literalMention("בספק", "ספק", "name")).toBe(true);
  });

  it("קידומות אחרות (ה/ו/כ/ש) נשארות נדחות - בלי הרחבת התקן", () => {
    expect(literalMention("הספק דמה", "ספק דמה", "name")).toBe(false);
    expect(literalMention("וספק דמה", "ספק דמה", "name")).toBe(false);
    expect(literalMention("כספק דמה", "ספק דמה", "name")).toBe(false);
    expect(literalMention("שספק דמה", "ספק דמה", "name")).toBe(false);
  });

  it("שם לא עברי או שדה שאינו name: בלי לוגיקת קידומת", () => {
    expect(literalMention("מabc נמכר", "abc", "name")).toBe(false);
    expect(literalMention("מ050-1234567", "050-1234567", "phone")).toBe(false);
    expect(literalMention("050-1234567", "050-1234567", "phone")).toBe(true);
  });

  it("אזכור חופשי ובלתי תלוי ממשיך לעבוד כמו קודם", () => {
    expect(literalMention("ספק דמה", "ספק דמה", "name")).toBe(true);
    expect(literalMention("אין כאן שם", "ספק דמה", "name")).toBe(false);
  });
});

describe("שילוב המסלולים המשותפים עם ניסוח עברי טבעי (ב/מ)", () => {
  const catalog: PurchaseProposalCatalog = {
    seasons: [{ id: 5, ownerId: OWNER, name: "עונת דמה 2026" }],
    suppliers: [
      { id: 31, ownerId: OWNER, name: "ספק דמה", archived: false },
      { id: 32, ownerId: 999, name: "ספק דמה", archived: false }, // same name, another tenant: never counted
    ],
    products: [{ id: 41, ownerId: OWNER, name: "מוצר דמה", archived: false }],
  };

  it("רכישה: העדכון המלא בניסוח P1 הטבעי נפתר כעת (קונטרפקטואלי לריצה החיה)", () => {
    const body = {
      kind: "update",
      season: "עונת דמה 2026",
      supplier: "ספק דמה",
      type: "regular",
      addLines: [{ product: "מוצר דמה", boxCount: 3, itemsPerBox: 12, unitCost: 7 }],
    };
    const text = "בעונת דמה 2026 קניתי מספק דמה 3 ארגזים של 12 יחידות של מוצר דמה ב-7 שקלים ליחידה, רכישה רגילה";
    const r = applyPurchaseProposalInterpretation(newPurchaseProposal(ctx), body, text, 0, ctx, catalog);
    expect(r.outcome).toBe("updated");
    expect(r.state.seasonId).toBe(5);
    expect(r.state.supplierId).toBe(31); // tenant-scoped resolution, not row 32
    expect(r.preview.lines[0]).toMatchObject({ product: "מוצר דמה", boxCount: 3, itemsPerBox: 12, items: 36, amountCents: 25200 });
    expect(r.preview.saved).toBe(false);
  });

  it("רכישה שלילי: קידומת לא מאושרת (ה) עדיין נדחית; זיהוי טננט נשמר", () => {
    const body = { kind: "update", supplier: "ספק דמה" };
    const r = applyPurchaseProposalInterpretation(newPurchaseProposal(ctx), body, "קניתי מהספק דמה", 0, ctx, catalog);
    expect(r.outcome).toBe("rejected");
    expect(r.state.supplierId).toBeNull();
  });

  it("ספק: שם חדש בניסוח מקודם עובר; שם משתנה בשדה name בלבד", () => {
    const state = newSupplierProposal(ctx);
    const r = applySupplierProposalInterpretation(
      state,
      { kind: "update", fields: { name: "ספק דמה" } },
      "רשום מספק דמה בבקשה",
      state.revision,
      ctx,
      [],
    );
    expect(r.outcome).toBe("updated");
    expect(r.state.fields.name).toBe("ספק דמה");
    const neg = applySupplierProposalInterpretation(
      state,
      { kind: "update", fields: { name: "ספק דמה" } },
      "רשום הספק דמה בבקשה",
      state.revision,
      ctx,
      [],
    );
    expect(neg.outcome).toBe("rejected");
  });
});
