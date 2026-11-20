/**
 * Purchase chat lane - pure layer tests. No service, DAL, model or persistence:
 * the deterministic fixed-syntax fake stands in for the future AI interpreter,
 * and every assertion confirms nothing is saved (review-only staging).
 */
import {
  GoodsType,
  MAX_BOXES_PER_LINE,
  type ChatPurchaseProposal,
  type ProposalContext,
} from "@seasonal-manager/shared-types";
import {
  applyPurchaseProposalInterpretation,
  newPurchaseProposal,
  purchaseProposalPreview,
  type PurchaseProposalCatalog,
} from "./Assistant.purchase-proposal";
import { fakePurchaseInterpreter } from "./Assistant.purchase-fake";

const OWNER = 11;
const ctx: ProposalContext = {
  ownerId: OWNER,
  conversationId: 77,
  draftId: "purchase-draft-1",
  currentSeasonId: 5,
};
const catalog: PurchaseProposalCatalog = {
  seasons: [
    { id: 5, ownerId: OWNER, name: "קיץ 2026" },
    { id: 6, ownerId: 999, name: "עונה של מישהו אחר" },
  ],
  suppliers: [
    { id: 31, ownerId: OWNER, name: "משה כהן", archived: false },
    { id: 32, ownerId: OWNER, name: "ירקות האחים", archived: false },
    { id: 33, ownerId: 999, name: "ספק זר", archived: false },
  ],
  products: [
    { id: 41, ownerId: OWNER, name: "עגבניה", archived: false },
    { id: 42, ownerId: OWNER, name: "מלפפון", archived: false },
    { id: 43, ownerId: 999, name: "מוצר זר", archived: false },
  ],
};

const fresh = () => newPurchaseProposal(ctx);
const turn = (
  state: ChatPurchaseProposal,
  text: string,
  revision = state.revision,
) =>
  applyPurchaseProposalInterpretation(
    state,
    fakePurchaseInterpreter(text),
    text,
    revision,
    ctx,
    catalog,
  );

describe("Assistant.purchase-proposal (מסלול רכישה בצ׳אט - שכבה טהורה)", () => {
  it("יוצר הצעה קשורה להקשר עם עונה נוכחית; הקשר זר נדחה", () => {
    const p = fresh();
    expect(p.revision).toBe(0);
    expect(p.seasonId).toBe(5);
    expect(p.lines).toEqual([]);
    expect(() =>
      purchaseProposalPreview(p, { ...ctx, ownerId: 999 }, catalog),
    ).toThrow("invalid_purchase_proposal_scope_or_state");
  });

  it("תחביר קבוע מלא: שורה מתעדכנת ומוכנה לבדיקה בלבד, בלי שמירה", () => {
    const r = turn(
      fresh(),
      "ספק: משה כהן\nסוג: רגיל\nשורה: עגבניה | 10 | 20 | מחיר 3.5",
    );
    expect(r.outcome).toBe("updated");
    expect(r.preview.readyForReview).toBe(true);
    expect(r.preview.saved).toBe(false);
    expect(r.preview.supplier).toBe("משה כהן");
    expect(r.preview.season).toBe("קיץ 2026");
    expect(r.preview.lines[0]).toMatchObject({
      product: "עגבניה",
      boxCount: 10,
      itemsPerBox: 20,
      items: 200,
      amountCents: 70000,
    });
    expect(r.preview.totalCents).toBe(70000);
  });

  it("ולידציה משותפת: כמות קרטונים מעל התקרה של הסכימה הקיימת נדחית", () => {
    const r = turn(
      fresh(),
      `ספק: משה כהן\nסוג: רגיל\nשורה: עגבניה | ${MAX_BOXES_PER_LINE + 1} | 20 | מחיר 3.5`,
    );
    expect(r.outcome).toBe("rejected");
    expect(r.state.lines).toEqual([]);
  });

  it("בסיס כפול (מחיר ליחידה וגם מחיר לקרטון) חוסם בדיקה עם שגיאת XOR", () => {
    const r = applyPurchaseProposalInterpretation(
      fresh(),
      {
        kind: "update",
        supplier: "משה כהן",
        type: GoodsType.Regular,
        addLines: [
          {
            product: "עגבניה",
            boxCount: 10,
            itemsPerBox: 20,
            unitCost: 3.5,
            boxPriceCents: 7000,
          },
        ],
      },
      "ספק משה כהן שורה עגבניה",
      0,
      ctx,
      catalog,
    );
    expect(r.outcome).toBe("updated");
    expect(r.preview.readyForReview).toBe(false);
    expect(r.preview.issues).toContain(
      "שורה 1: יש לציין מחיר ליחידה או מחיר לקרטון, לא שניהם",
    );
  });

  it("רכישה רגילה בלי מחיר: ההצעה מתעדכנת אבל לא מוכנה לבדיקה", () => {
    const r = applyPurchaseProposalInterpretation(
      fresh(),
      {
        kind: "update",
        supplier: "משה כהן",
        type: GoodsType.Regular,
        addLines: [{ product: "עגבניה", boxCount: 10, itemsPerBox: 20 }],
      },
      "ספק משה כהן שורה עגבניה",
      0,
      ctx,
      catalog,
    );
    expect(r.outcome).toBe("updated");
    expect(r.preview.issues).toContain("שורה 1: חובה להזין מחיר קנייה");
    expect(r.preview.readyForReview).toBe(false);
    expect(r.preview.totalCents).toBeNull();
  });

  it("קונסיגנציה: בלי מחיר ובעלת אחוז מוכנה; עם מחיר נחסמת", () => {
    const ok = turn(
      fresh(),
      "ספק: משה כהן\nסוג: קונסיגנציה 25\nשורה: עגבניה | 10 | 20 | מחיר קרטון 70",
    );
    expect(ok.preview.issues).toContain("שורה 1: בקונסיגנציה אין מחיר קנייה");
    const clean1 = applyPurchaseProposalInterpretation(
      fresh(),
      {
        kind: "update",
        supplier: "משה כהן",
        type: GoodsType.Consignment,
        consignmentPercent: 25,
        addLines: [{ product: "עגבניה", boxCount: 10, itemsPerBox: 20 }],
      },
      "ספק משה כהן שורה עגבניה",
      0,
      ctx,
      catalog,
    );
    expect(clean1.outcome).toBe("updated");
    expect(clean1.preview.readyForReview).toBe(true);
    expect(clean1.preview.totalCents).toBeNull();
    const noPercent = applyPurchaseProposalInterpretation(
      fresh(),
      {
        kind: "update",
        supplier: "משה כהן",
        type: GoodsType.Consignment,
        addLines: [{ product: "עגבניה", boxCount: 10, itemsPerBox: 20 }],
      },
      "ספק משה כהן שורה עגבניה",
      0,
      ctx,
      catalog,
    );
    expect(noPercent.preview.issues).toContain("חובה לציין אחוז קונסיגנציה");
  });

  it("מחיר קרטון מדויק: 97.42 לקרטון נשמר כאגורות שלמות, 100 קרטונים מדויקים", () => {
    const r = turn(
      fresh(),
      "ספק: משה כהן\nסוג: רגיל\nשורה: עגבניה | 100 | 20 | מחיר קרטון 97.42",
    );
    expect(r.outcome).toBe("updated");
    expect(r.preview.lines[0].boxPriceCents).toBe(9742);
    expect(r.preview.lines[0].amountCents).toBe(974200);
    expect(r.preview.totalCents).toBe(974200);
    expect(r.preview.readyForReview).toBe(true);
  });

  it("מחיר קרטון עם יותר משתי ספרות עשרוניות נדחה בלי עיגול שקט", () => {
    const r = turn(
      fresh(),
      "ספק: משה כהן\nסוג: רגיל\nשורה: עגבניה | 100 | 20 | מחיר קרטון 97.425",
    );
    expect(r.outcome).toBe("clarify");
    expect(r.state.lines).toEqual([]);
  });

  it("ספק חדש מתועד בהצעה ולא נשמר; מנוקה במפורש; ספק קיים מחליף אותו", () => {
    const withNew = turn(
      fresh(),
      "ספק חדש: דוד לוי טלפון 050-1234567\nסוג: רגיל\nשורה: עגבניה | 5 | 10 | מחיר 2",
    );
    expect(withNew.outcome).toBe("updated");
    expect(withNew.preview.newSupplierName).toBe("דוד לוי");
    expect(withNew.preview.supplier).toBeNull();
    expect(withNew.preview.saved).toBe(false);
    expect(withNew.preview.readyForReview).toBe(true);
    const cleared = turn(withNew.state, "בלי ספק חדש");
    expect(cleared.preview.newSupplierName).toBeNull();
    expect(cleared.preview.issues).toContain("חובה לבחור ספק");
    const existing = turn(withNew.state, "ספק: ירקות האחים");
    expect(existing.preview.supplier).toBe("ירקות האחים");
    expect(existing.preview.newSupplierName).toBeNull();
  });

  it("ספק חדש בשם שכבר קיים (כולל בארכיון) מחזיר הבהרה", () => {
    const r = turn(fresh(), "ספק חדש: משה כהן");
    expect(r.outcome).toBe("clarify");
    expect(r.reply).toContain("כבר קיים ספק");
    expect(r.state.newSupplier).toBeNull();
  });

  it("שם מוצר שלא נאמר ממש נדחה (שומר אזכור מילולי); מוצר לא קיים נדחה", () => {
    const paraphrase = applyPurchaseProposalInterpretation(
      fresh(),
      {
        kind: "update",
        addLines: [{ product: "עגבניה", boxCount: 1, itemsPerBox: 5, unitCost: 1 }],
      },
      "תוסיף בבקשה את מה שדיברנו עליו",
      0,
      ctx,
      catalog,
    );
    expect(paraphrase.outcome).toBe("rejected");
    expect(paraphrase.state.lines).toEqual([]);
    const unknown = turn(
      fresh(),
      "שורה: אבוקדו | 1 | 5 | מחיר 1",
    );
    expect(unknown.outcome).toBe("rejected");
    expect(unknown.state.lines).toEqual([]);
  });

  it("מוצר או ספק של משתמש אחר לא נחשבים ולא נחשפים", () => {
    const foreignProduct = turn(fresh(), "שורה: מוצר זר | 1 | 5 | מחיר 1");
    expect(foreignProduct.outcome).toBe("rejected");
    expect(foreignProduct.reply).toContain("לא מצאתי מוצר");
    const foreignSupplier = turn(fresh(), "ספק: ספק זר");
    expect(foreignSupplier.outcome).toBe("clarify");
    expect(foreignSupplier.reply).not.toContain("של משתמש אחר");
  });

  it("שורה כפולה מחזירה הבהרה; מחיקת שורה עובדת; מחיקה של שורה שאינה קיימת נדחית", () => {
    const base = turn(
      fresh(),
      "ספק: משה כהן\nסוג: רגיל\nשורה: עגבניה | 5 | 10 | מחיר 2",
    );
    const dup = turn(base.state, "שורה: עגבניה | 1 | 1 | מחיר 1");
    expect(dup.outcome).toBe("clarify");
    expect(dup.state.lines).toHaveLength(1);
    const removed = turn(base.state, "מחק שורה: עגבניה");
    expect(removed.outcome).toBe("updated");
    expect(removed.state.lines).toHaveLength(0);
    expect(removed.preview.issues).toContain("חובה להוסיף לפחות שורה אחת");
    const removeMissing = turn(base.state, "מחק שורה: מלפפון");
    expect(removeMissing.outcome).toBe("rejected");
    expect(removeMissing.state.lines).toHaveLength(1);
  });

  it("החלפת שורות מלאה מחליפה את הרשימה בבת אחת", () => {
    const base = turn(
      fresh(),
      "ספק: משה כהן\nסוג: רגיל\nשורה: עגבניה | 5 | 10 | מחיר 2",
    );
    const replaced = turn(
      base.state,
      "החלף שורות: מלפפון | 3 | 15 | מחיר קרטון 40; עגבניה | 2 | 10 | מחיר 1.5",
    );
    expect(replaced.outcome).toBe("updated");
    expect(replaced.state.lines).toHaveLength(2);
    expect(replaced.preview.lines[0]).toMatchObject({
      product: "מלפפון",
      boxPriceCents: 4000,
      amountCents: 12000,
    });
    expect(replaced.preview.totalCents).toBe(12000 + 3000);
  });

  it("ביטול מפורש סוגר את ההצעה בלי שמירה; עדכון נוסף נדחה", () => {
    const base = turn(fresh(), "ספק: משה כהן");
    const cancelled = turn(base.state, "בטל את הרכישה");
    expect(cancelled.outcome).toBe("cancelled");
    expect(cancelled.state.cancelled).toBe(true);
    expect(cancelled.preview.saved).toBe(false);
    const after = turn(cancelled.state, "ספק: ירקות האחים", 2);
    expect(after.outcome).toBe("rejected");
    expect(after.state.cancelled).toBe(true);
  });

  it("ביטול ללא ניסוח מפורש נדחה", () => {
    const r = applyPurchaseProposalInterpretation(
      fresh(),
      { kind: "cancel" },
      "אני לא בטוח שזה מה שרציתי",
      0,
      ctx,
      catalog,
    );
    expect(r.outcome).toBe("rejected");
    expect(r.state.cancelled).toBe(false);
  });

  it("revision לא תואם נדחה בלי שינוי; אותו עדכון שוב נחשב unchanged", () => {
    const base = fresh();
    const stale = turn(base, "ספק: משה כהן", 9);
    expect(stale.outcome).toBe("rejected");
    expect(stale.state.supplierId).toBeNull();
    const once = turn(base, "ספק: משה כהן");
    const twice = turn(once.state, "ספק: משה כהן");
    expect(twice.outcome).toBe("unchanged");
    expect(twice.state.revision).toBe(once.state.revision);
  });

  it("בלי ספק ובלי סוג מוצגות שאלות מכוונות; clarify מחזיר את השאלה הנוכחית", () => {
    const empty = purchaseProposalPreview(fresh(), ctx, catalog);
    expect(empty.question).toBe("מאיזה ספק הרכישה? אפשר גם ספק חדש.");
    const withSupplier = turn(fresh(), "ספק: משה כהן");
    expect(withSupplier.preview.question).toBe("רכישה רגילה או קונסיגנציה?");
    const clarify = applyPurchaseProposalInterpretation(
      withSupplier.state,
      { kind: "clarify" },
      "מה חסר?",
      1,
      ctx,
      catalog,
    );
    expect(clarify.outcome).toBe("clarify");
    expect(clarify.reply).toBe("רכישה רגילה או קונסיגנציה?");
  });

  it("תווי בקרה בטקסט נדחים", () => {
    const r = turn(fresh(), "ספק: משה כהן");
    expect(r.outcome).toBe("rejected");
    expect(r.state.supplierId).toBeNull();
  });
});
