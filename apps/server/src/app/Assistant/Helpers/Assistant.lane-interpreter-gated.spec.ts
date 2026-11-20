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
