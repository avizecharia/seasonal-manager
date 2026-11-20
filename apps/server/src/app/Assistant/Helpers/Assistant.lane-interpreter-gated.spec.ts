import {
  LANE_CALL_CEILING,
  LANE_INTERPRET_OWNER,
  PURCHASE_INTERPRET_SYSTEM,
  SUPPLIER_INTERPRET_SYSTEM,
  StructuredLaneInterpreter,
  laneInterpretWindow,
  minimalPurchasePayload,
  minimalSupplierPayload,
  readLaneInterpretConfig,
} from "./Assistant.lane-interpreter-gated";
import { newSupplierProposal } from "./Assistant.supplier-proposal";
import { newPurchaseProposal } from "./Assistant.purchase-proposal";

const BASE_ENV = {
  SITE_NAME: "seasonal-manager-dev",
  GROQ_API_KEY: "gsk_test",
} as NodeJS.ProcessEnv;

const laneEnv = (lane: "supplier" | "purchase", extra: Record<string, string> = {}) => {
  const p = lane === "supplier" ? "ASSISTANT_SUPPLIER_INTERPRET" : "ASSISTANT_PURCHASE_INTERPRET";
  return {
    ...BASE_ENV,
    [`${p}_ENV`]: "seasonal-manager-dev",
    [`${p}_ENABLED`]: "1",
    [`${p}_FREE_VERIFIED`]: "1",
    [`${p}_ZDR_VERIFIED`]: "1",
    [`${p}_OWNER`]: String(LANE_INTERPRET_OWNER),
    [`${p}_SINCE`]: "1000",
    [`${p}_UNTIL`]: "2000",
    [`${p}_BUDGET_SINCE`]: "500",
    [`${p}_MAX_CALLS`]: "3",
    [`${p}_SYNTHETIC_NAMES`]: JSON.stringify(["דמה", "050-0000000", "עונה דמה", "ספק דמה", "מוצר דמה"]),
    [`${p}_SYNTHETIC_CONVERSATIONS`]: JSON.stringify([5]),
    [`${p}_SYNTHETIC_MESSAGES`]: JSON.stringify(["שם: דמה"]),
    ...extra,
  } as NodeJS.ProcessEnv;
};

describe("lane interpreter QA gate (default off, provisioned per round)", () => {
  it("כבוי כברירת מחדל בלי משתני סביבה", () => {
    expect(readLaneInterpretConfig("supplier", {}).enabled).toBe(false);
    expect(readLaneInterpretConfig("purchase", {}).enabled).toBe(false);
    expect(laneInterpretWindow("supplier", {}, 1500)).toBe(false);
  });

  it("נדלק רק עם כל הדגלים, החלון והבעלים", () => {
    expect(readLaneInterpretConfig("supplier", laneEnv("supplier")).enabled).toBe(true);
    expect(laneInterpretWindow("supplier", laneEnv("supplier"), 1500)).toBe(true);
    expect(laneInterpretWindow("supplier", laneEnv("supplier"), 999)).toBe(false);
    expect(laneInterpretWindow("supplier", laneEnv("supplier"), 2000)).toBe(false);
  });

  it("בלעדי: מסלול אחר פעיל מכבה את השער", () => {
    for (const other of [
      { ASSISTANT_ENGINE_ENABLED: "1" },
      { ASSISTANT_INTERPRET_ENABLED: "1" },
      { ASSISTANT_CUSTOMER_INTERPRET_ENABLED: "1" },
      { ASSISTANT_SAVE_ENABLED: "1" },
      { ASSISTANT_PURCHASE_INTERPRET_ENABLED: "1" }, // sibling lane
    ])
      expect(readLaneInterpretConfig("supplier", laneEnv("supplier", other)).enabled).toBe(false);
    expect(readLaneInterpretConfig("purchase", laneEnv("purchase", { ASSISTANT_SUPPLIER_INTERPRET_ENABLED: "1" })).enabled).toBe(false);
  });

  it("תקרת קריאות קשיחה ועוגן תקציב נדרש", () => {
    expect(readLaneInterpretConfig("supplier", laneEnv("supplier", { ASSISTANT_SUPPLIER_INTERPRET_MAX_CALLS: String(LANE_CALL_CEILING + 1) })).enabled).toBe(false);
    expect(readLaneInterpretConfig("supplier", laneEnv("supplier", { ASSISTANT_SUPPLIER_INTERPRET_MAX_CALLS: "2" })).maxCalls).toBe(2);
    expect(readLaneInterpretConfig("supplier", laneEnv("supplier", { ASSISTANT_SUPPLIER_INTERPRET_BUDGET_SINCE: "1500" })).enabled).toBe(false);
  });

  it("ללא רשימת שמות סינתטית מפורשת השער סגור", () => {
    const env = laneEnv("supplier");
    delete (env as Record<string, string>)["ASSISTANT_SUPPLIER_INTERPRET_SYNTHETIC_NAMES"];
    expect(readLaneInterpretConfig("supplier", env).enabled).toBe(false);
    expect(readLaneInterpretConfig("supplier", laneEnv("supplier", { ASSISTANT_SUPPLIER_INTERPRET_SYNTHETIC_NAMES: "[]" })).enabled).toBe(false);
    expect(readLaneInterpretConfig("supplier", laneEnv("supplier", { ASSISTANT_SUPPLIER_INTERPRET_SYNTHETIC_NAMES: "not json" })).enabled).toBe(false);
    expect(readLaneInterpretConfig("supplier", laneEnv("supplier", { ASSISTANT_SUPPLIER_INTERPRET_SYNTHETIC_CONVERSATIONS: "[]" })).enabled).toBe(false);
    expect(readLaneInterpretConfig("supplier", laneEnv("supplier", { ASSISTANT_SUPPLIER_INTERPRET_SYNTHETIC_MESSAGES: "[]" })).enabled).toBe(false);
  });

  it("ערך מחוץ לרשימה הסינתטית חוסם קריאת מודל לפני התשתית", async () => {
    let calls = 0;
    const ledger = { reserve: jest.fn(async () => ({ ok: true, id: 1 })), settle: jest.fn(), fail: jest.fn(), block: jest.fn() };
    const transport = { call: jest.fn(async () => { calls += 1; return { kind: "clarify" }; }) };
    const env = laneEnv("supplier");
    const core = new StructuredLaneInterpreter(
      ledger as never,
      transport as never,
      () => readLaneInterpretConfig("supplier", env),
      SUPPLIER_INTERPRET_SYSTEM,
      minimalSupplierPayload,
      (raw) => raw,
      () => 1500,
    );
    const ctx = { ownerId: LANE_INTERPRET_OWNER, conversationId: 5, draftId: "d" };
    const state = newSupplierProposal(ctx);
    state.fields = { name: "ספק אמיתי מהעסק" };
    await expect(core.interpret({ text: "שם: דמה", context: ctx, state, syntheticEvidence: ["ספק אמיתי מהעסק"] })).rejects.toThrow();
    expect(calls).toBe(0);
    expect(ledger.reserve).not.toHaveBeenCalled();
    await expect(core.interpret({ text: "שם: דמה", context: ctx, state })).rejects.toThrow(); // no evidence at all
    expect(calls).toBe(0);
    // Unregistered conversation: refused even with rostered values.
    await expect(core.interpret({ text: "שם: דמה", context: { ...ctx, conversationId: 999 }, state, syntheticEvidence: ["דמה"] })).rejects.toThrow();
    expect(calls).toBe(0);
    // Unregistered message free text: refused even in a registered conversation.
    await expect(core.interpret({ text: "שם: ספק אמיתי מהעסק", context: ctx, state, syntheticEvidence: ["דמה"] })).rejects.toThrow();
    expect(calls).toBe(0);
    state.fields = { name: "דמה" };
    await expect(core.interpret({ text: "שם: דמה", context: ctx, state, syntheticEvidence: ["דמה"] })).resolves.toEqual({ kind: "clarify" });
    expect(calls).toBe(1);
  });

  it("המטען למודל מכיל רק את ההודעה ושדות הטיוטה, ללא קטלוג", () => {
    const ctx = { ownerId: LANE_INTERPRET_OWNER, conversationId: 5, draftId: "d" };
    const supplierState = newSupplierProposal(ctx);
    supplierState.fields = { name: "דמה", phone: "050-0000000" };
    expect(minimalSupplierPayload({ text: "היי", context: ctx, state: supplierState })).toEqual({
      message: "היי",
      proposal: { name: "דמה", phone: "050-0000000", email: null, cancelled: false },
    });
    const purchaseState = newPurchaseProposal(ctx);
    expect(minimalPurchasePayload({ text: "קנה", context: ctx, state: purchaseState })).toEqual({
      message: "קנה",
      proposal: { seasonId: null, supplierId: null, newSupplier: null, type: null, consignmentPercent: null, lines: [], cancelled: false },
    });
    expect(SUPPLIER_INTERPRET_SYSTEM).toContain("אין פעולת שמירה");
    expect(PURCHASE_INTERPRET_SYSTEM).toContain("אין פעולת שמירה");
  });

  it("המפענח המנוהל נכשל סגור מחוץ לחלון ולא קורא לתשתית", async () => {
    let calls = 0;
    const ledger = { reserve: jest.fn(), settle: jest.fn(), fail: jest.fn(), block: jest.fn() };
    const transport = { call: jest.fn(async () => { calls += 1; return { kind: "clarify" }; }) };
    const core = new StructuredLaneInterpreter(
      ledger as never,
      transport as never,
      () => readLaneInterpretConfig("supplier", {}),
      SUPPLIER_INTERPRET_SYSTEM,
      minimalSupplierPayload,
      (raw) => raw,
    );
    const ctx = { ownerId: LANE_INTERPRET_OWNER, conversationId: 5, draftId: "d" };
    expect(core.enabled(ctx)).toBe(false);
    await expect(core.interpret({ text: "שם: דמה", context: ctx, state: newSupplierProposal(ctx) })).rejects.toThrow();
    expect(calls).toBe(0);
    expect(ledger.reserve).not.toHaveBeenCalled();
  });
});

/* --------------------------------------------------------------------------
 * Purchase-lane prompt contract + plumbing tests.
 *
 * SCOPE HONESTY: the canned transports/fetches below return fixed bodies.
 * They prove the gate, scope binding, ledger accounting and the reducer's
 * handling of each response kind. They CANNOT prove that the live model
 * follows the revised prompt - that remains a live-window qualification.
 * ------------------------------------------------------------------------ */

import { GoodsType } from "@seasonal-manager/shared-types";
import {
  applyPurchaseProposalInterpretation,
  newPurchaseProposal as newPurchase,
  type PurchaseProposalCatalog,
} from "./Assistant.purchase-proposal";
import { MAX_COMPLETION_TOKENS, PROMPT_TOKEN_CAP, promptTokenBound } from "./GroqAssistant.engine";
import { GroqProposalTransport } from "./GroqProposal.transport";

const PURCHASE_CTX = { ownerId: LANE_INTERPRET_OWNER, conversationId: 5, draftId: "d" };
const FULL_MESSAGE = "עונה דמה, קניתי אצל ספק דמה 3 ארגזים של 12 יחידות של מוצר דמה ב-7 שקלים ליחידה, רכישה רגילה";
const UNITS_ONLY_MESSAGE = "עונה דמה, קניתי אצל ספק דמה 20 יחידות של מוצר דמה ב-7 שקלים ליחידה, רכישה רגילה";
const ROSTER = ["עונה דמה", "ספק דמה", "מוצר דמה"];
const purchaseEnv = () =>
  laneEnv("purchase", {
    ASSISTANT_PURCHASE_INTERPRET_SYNTHETIC_NAMES: JSON.stringify(ROSTER),
    ASSISTANT_PURCHASE_INTERPRET_SYNTHETIC_MESSAGES: JSON.stringify([FULL_MESSAGE, UNITS_ONLY_MESSAGE]),
  });
const purchaseCatalog: PurchaseProposalCatalog = {
  seasons: [{ id: 5, ownerId: LANE_INTERPRET_OWNER, name: "עונה דמה" }],
  suppliers: [{ id: 31, ownerId: LANE_INTERPRET_OWNER, name: "ספק דמה", archived: false }],
  products: [{ id: 41, ownerId: LANE_INTERPRET_OWNER, name: "מוצר דמה", archived: false }],
};
const purchaseCore = (ledger: unknown, transport: unknown) =>
  new StructuredLaneInterpreter(
    ledger as never,
    transport as never,
    () => readLaneInterpretConfig("purchase", purchaseEnv()),
    PURCHASE_INTERPRET_SYSTEM,
    minimalPurchasePayload,
    (raw) => raw,
    () => 1500,
  );
const ledgerMock = () => ({
  reserve: jest.fn(async (_bound?: number) => ({ ok: true as const, id: 1 })),
  settle: jest.fn(async (_id?: number, _bound?: number) => {}),
  fail: jest.fn(async () => {}),
  block: jest.fn(async () => {}),
});

describe("תחוז שורת הרכישה בשורת הפרומפט (deterministic prompt contract)", () => {
  it("מגדיר את הצורה הנורמלית ארגזים × יחידות ואת מיפוי המחירים והסוג", () => {
    expect(PURCHASE_INTERPRET_SYSTEM).toContain("boxCount הוא מספר הארגזים");
    expect(PURCHASE_INTERPRET_SYSTEM).toContain("itemsPerBox הוא מספר היחידות בתוך ארגז אחד");
    expect(PURCHASE_INTERPRET_SYSTEM).toContain("מחיר לארגז הוא boxPriceCents באגורות");
    expect(PURCHASE_INTERPRET_SYSTEM).toContain("מחיר ליחידה הוא unitCost בשקלים");
    expect(PURCHASE_INTERPRET_SYSTEM).toContain('"רכישה רגילה" היא type regular');
  });

  it("יחידות בלבד בלי מבנה ארגזים: אין ניחוש אריזה ואין המרת יחידות לארגזים", () => {
    expect(PURCHASE_INTERPRET_SYSTEM).toContain("אין לנחש אריזה");
    expect(PURCHASE_INTERPRET_SYSTEM).toContain("אין להפוך יחידות לארגזים");
    expect(PURCHASE_INTERPRET_SYSTEM).toContain("אל תכלול את addLines");
  });

  it("הדוגמה אינה משפט הבדיקה הרשום של הסבב ואינה מכילה זהויות בדיקה", () => {
    expect(PURCHASE_INTERPRET_SYSTEM).toContain("עונה לדוגמה");
    expect(PURCHASE_INTERPRET_SYSTEM).not.toContain("בעונת דמה 2026 קניתי מספק דמה 20 יחידות");
    expect(PURCHASE_INTERPRET_SYSTEM).not.toContain(UNITS_ONLY_MESSAGE);
    expect(PURCHASE_INTERPRET_SYSTEM).not.toContain(FULL_MESSAGE);
  });

  it("משמרות הקיימות לא נחלשו: clarify, דיוק מחיר, אין שמירה", () => {
    expect(PURCHASE_INTERPRET_SYSTEM).toContain('{"kind":"clarify"}');
    expect(PURCHASE_INTERPRET_SYSTEM).toContain("שתי ספרות אחרי הנקודה");
    expect(PURCHASE_INTERPRET_SYSTEM).toContain("אל תעתיק את מציני המקום");
    expect(PURCHASE_INTERPRET_SYSTEM).toContain("אין פעולת שמירה");
    expect(PURCHASE_INTERPRET_SYSTEM).toContain("כשאין פירוש יחיד");
  });

  it("אורך הפרומפט נשאר במרווח מתחת לתקרת הטוקנים", () => {
    const bound = promptTokenBound([
      { content: PURCHASE_INTERPRET_SYSTEM },
      { content: JSON.stringify({ message: UNITS_ONLY_MESSAGE, proposal: {} }) },
    ]);
    expect(bound).toBeLessThan(PROMPT_TOKEN_CAP * 0.8);
  });
});

describe("צנרת מסלול רכישה עם תשתית משומנת (plumbing בלבד, לא התנהגות מודל חי)", () => {
  it("עדכון מלא תקין: settle עם עוגן החשבונאות, והמפחת פותר עונה/ספק/שורה", async () => {
    const ledger = ledgerMock();
    const body = {
      kind: "update",
      season: "עונה דמה",
      supplier: "ספק דמה",
      type: "regular",
      addLines: [{ product: "מוצר דמה", boxCount: 3, itemsPerBox: 12, unitCost: 7 }],
    };
    const transport = { call: jest.fn(async () => body) };
    const core = purchaseCore(ledger, transport);
    const state = newPurchase(PURCHASE_CTX);
    const parsed = await core.interpret({ text: FULL_MESSAGE, context: PURCHASE_CTX, state, syntheticEvidence: [] });
    expect(parsed).toEqual(body);
    expect(ledger.settle).toHaveBeenCalledTimes(1);
    // Accounting anchor: settle writes the same fixed bound that reserve took, never observed usage.
    expect(ledger.settle.mock.calls[0][1]).toBe(ledger.reserve.mock.calls[0][0]);
    expect(ledger.settle.mock.calls[0][1]).toBe(
      promptTokenBound([
        { content: PURCHASE_INTERPRET_SYSTEM },
        { content: JSON.stringify(minimalPurchasePayload({ text: FULL_MESSAGE, context: PURCHASE_CTX, state })) },
      ]) + MAX_COMPLETION_TOKENS,
    );
    const r = applyPurchaseProposalInterpretation(state, parsed, FULL_MESSAGE, 0, PURCHASE_CTX, purchaseCatalog);
    expect(r.outcome).toBe("updated");
    expect(r.preview.season).toBe("עונה דמה");
    expect(r.preview.supplier).toBe("ספק דמה");
    expect(r.preview.lines[0]).toMatchObject({ product: "מוצר דמה", boxCount: 3, itemsPerBox: 12, items: 36, amountCents: 25200 });
    expect(r.preview.totalCents).toBe(25200);
    expect(r.preview.readyForReview).toBe(true);
    expect(r.preview.saved).toBe(false);
  });

  it("יחידות בלבד: עדכון חלקי בלי addLines - הנאמר נשמר, השורה ממתינה להשלמה", async () => {
    const ledger = ledgerMock();
    // Canned body encodes the INTENDED model output per the revised prompt
    // (omit addLines, keep explicit keys). It proves reducer handling only.
    const body = { kind: "update", season: "עונה דמה", supplier: "ספק דמה", type: "regular" };
    const transport = { call: jest.fn(async () => body) };
    const core = purchaseCore(ledger, transport);
    const state = newPurchase(PURCHASE_CTX);
    const parsed = await core.interpret({ text: UNITS_ONLY_MESSAGE, context: PURCHASE_CTX, state, syntheticEvidence: [] });
    const r = applyPurchaseProposalInterpretation(state, parsed, UNITS_ONLY_MESSAGE, 0, PURCHASE_CTX, purchaseCatalog);
    expect(r.outcome).toBe("updated");
    expect(r.state.seasonId).toBe(5);
    expect(r.state.supplierId).toBe(31);
    expect(r.state.type).toBe(GoodsType.Regular);
    expect(r.state.lines).toEqual([]);
    expect(r.preview.readyForReview).toBe(false);
    expect(r.preview.saved).toBe(false);
    expect(r.preview.issues).toContain("חובה להוסיף לפחות שורה אחת");
    expect(r.preview.question).toBeTruthy();
  });

  it("clarify משומנת: שאלת השדה החסר הראשונה, בלי שינוי מצב (משקפף את P1)", async () => {
    const ledger = ledgerMock();
    const transport = { call: jest.fn(async () => ({ kind: "clarify" })) };
    const core = purchaseCore(ledger, transport);
    const state = newPurchase(PURCHASE_CTX);
    const parsed = await core.interpret({ text: FULL_MESSAGE, context: PURCHASE_CTX, state, syntheticEvidence: [] });
    expect(parsed).toEqual({ kind: "clarify" });
    expect(ledger.settle).toHaveBeenCalledTimes(1);
    const r = applyPurchaseProposalInterpretation(state, parsed, FULL_MESSAGE, 0, PURCHASE_CTX, purchaseCatalog);
    expect(r.outcome).toBe("clarify");
    expect(r.state.revision).toBe(0);
    expect(r.state.seasonId).toBeNull();
    expect(r.reply).toBe("באיזו עונה הרכישה?");
  });

  it("גוף לא תקין לסכימה: דחייה invalid_interpretation וסימון fail, לא settle", async () => {
    const ledger = ledgerMock();
    const transport = { call: jest.fn(async () => ({ kind: "update", bogus: true })) };
    const parse = (raw: unknown) => {
      const { purchaseInterpretationSchema } = jest.requireActual("./Assistant.purchase-proposal") as typeof import("./Assistant.purchase-proposal");
      const { valid } = jest.requireActual("./Assistant.proposal-fields") as typeof import("./Assistant.proposal-fields");
      return valid(purchaseInterpretationSchema, raw) ? raw : null;
    };
    const core = new StructuredLaneInterpreter(
      ledger as never,
      transport as never,
      () => readLaneInterpretConfig("purchase", purchaseEnv()),
      PURCHASE_INTERPRET_SYSTEM,
      minimalPurchasePayload,
      parse,
      () => 1500,
    );
    await expect(
      core.interpret({ text: FULL_MESSAGE, context: PURCHASE_CTX, state: newPurchase(PURCHASE_CTX), syntheticEvidence: [] }),
    ).rejects.toThrow("invalid_interpretation");
    expect(ledger.fail).toHaveBeenCalledWith(1);
    expect(ledger.settle).not.toHaveBeenCalled();
  });

  it("429 מהספק: block עם retry-after, לא fail; 401: provider_auth_failed ו-fail", async () => {
    const mkFetch = (status: number) => async () => ({
      ok: false,
      status,
      headers: { get: (n: string) => (n.toLowerCase() === "retry-after" ? "2" : null) },
      text: async () => "",
    });
    for (const status of [429, 401]) {
      const ledger = ledgerMock();
      const transport = new GroqProposalTransport(
        () => "gsk_test",
        mkFetch(status) as never,
        () => true,
        (raw) => raw,
      );
      const core = purchaseCore(ledger, transport);
      await expect(
        core.interpret({ text: FULL_MESSAGE, context: PURCHASE_CTX, state: newPurchase(PURCHASE_CTX), syntheticEvidence: [] }),
      ).rejects.toThrow(status === 429 ? "provider_rate_limited" : "provider_auth_failed");
      if (status === 429) {
        expect(ledger.block).toHaveBeenCalledTimes(1);
        expect(ledger.fail).not.toHaveBeenCalled();
      } else {
        expect(ledger.fail).toHaveBeenCalledWith(1);
        expect(ledger.block).not.toHaveBeenCalled();
      }
      expect(ledger.settle).not.toHaveBeenCalled();
    }
  });
});
