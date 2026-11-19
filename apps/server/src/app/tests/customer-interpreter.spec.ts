import {
  CUSTOMER_INTERPRET_SHAPES, CUSTOMER_INTERPRET_SYSTEM, StructuredCustomerInterpreter,
  minimalCustomerPayload, parseCustomerInterpretation,
} from "../Assistant/Helpers/Assistant.customer-interpreter";
import {
  applyCustomerProposalInterpretation as apply, newCustomerProposal as create,
} from "../Assistant/Helpers/Assistant.customer-proposal";
import { Test } from "@nestjs/testing";
import { DataSource } from "typeorm";
import { CustomerProposalFixture } from "../Assistant/Service/CustomerProposal.fixture";
import { CUSTOMER_INTERPRETER } from "../Assistant/Helpers/Assistant.customer-interpreter";
import { CustomerProposalService } from "../Assistant/Service/CustomerProposal.service";

const ctx = { ownerId: 11, conversationId: 23, draftId: "synthetic-customer" };
const catalog = [{ ownerId: 11, name: "לקוח דמה קיים", archived: false }];
const config = { enabled: true, owner: 11, since: 1000, until: 1100000, budgetSince: 1000, maxCalls: 6, model: "openai/gpt-oss-120b" };
function setup(candidate: unknown = { kind: "update", fields: { name: "לקוח דמה חדש" } }, over: Partial<typeof config> = {}) {
  const ledger = {
    reserve: jest.fn().mockResolvedValue({ ok: true, id: 1 }),
    settle: jest.fn().mockResolvedValue(undefined),
    fail: jest.fn().mockResolvedValue(undefined),
    block: jest.fn().mockResolvedValue(undefined),
  };
  const transport = { call: jest.fn().mockResolvedValue(candidate) };
  const scope = jest.fn().mockReturnValue(true);
  const adapter = new StructuredCustomerInterpreter(ledger, transport, () => ({ ...config, ...over }), scope, () => 2000, 10);
  return { ledger, transport, scope, adapter };
}
const input = (text = "לקוח חדש בשם לקוח דמה חדש") => ({ text, context: ctx, state: create(ctx) });

describe("local customer interpreter (default off, mock transport only)", () => {
  it("is disabled without explicit scope and never calls or reserves", async () => {
    const off = new StructuredCustomerInterpreter(setup().ledger, setup().transport, () => ({ ...config, enabled: false }), () => true, () => 2000);
    expect(off.enabled(ctx)).toBe(false);
    const noScope = setup();
    const a = new StructuredCustomerInterpreter(noScope.ledger, noScope.transport, () => config, undefined, () => 2000);
    expect(a.enabled(ctx)).toBe(false);
    await expect(a.interpret(input())).rejects.toThrow();
    expect(noScope.transport.call).not.toHaveBeenCalled();
    expect(noScope.ledger.reserve).not.toHaveBeenCalled();
  });
  it.each([
    ["other owner", { owner: 12 }], ["expired", { until: 1500 }], ["window over 20 minutes", { until: 1000 + 21 * 60_000 }],
    ["not started", { since: 5000 }], ["no call cap", { maxCalls: 0 }],
  ])("refuses outside the managed scope: %s", async (_n, over) => {
    const s = setup(undefined, over as never);
    await expect(s.adapter.interpret(input())).rejects.toThrow();
    expect(s.transport.call).not.toHaveBeenCalled();
  });
  it("reserves with its own anchor and cap, then settles and returns the strict candidate", async () => {
    const s = setup();
    await expect(s.adapter.interpret(input())).resolves.toEqual({ kind: "update", fields: { name: "לקוח דמה חדש" } });
    expect(s.ledger.reserve).toHaveBeenCalledWith(expect.any(Number), 2000, { sinceMs: 1000, maxCalls: 6 });
    expect(s.ledger.settle).toHaveBeenCalledTimes(1);
    const body = s.transport.call.mock.calls[0][0];
    expect(body.messages[0].content).toBe(CUSTOMER_INTERPRET_SYSTEM);
    expect(JSON.parse(body.messages[1].content)).toEqual({
      message: "לקוח חדש בשם לקוח דמה חדש", proposal: { name: null, phone: null, email: null, cancelled: false },
    });
  });
  it("sends only the message and current fields: no ids, catalog, owner or conversation", () => {
    const state = { ...create(ctx), fields: { name: "א", phone: "050-0000000" } };
    const p = JSON.stringify(minimalCustomerPayload({ text: "x", context: ctx, state }));
    expect(p).not.toMatch(/ownerId|conversationId|draft|catalog/);
    expect(Object.keys(JSON.parse(p))).toEqual(["message", "proposal"]);
  });
  it("never calls when the shared budget refuses", async () => {
    const s = setup();
    s.ledger.reserve.mockResolvedValue({ ok: false, reason: "calls", retryAfterMs: 1 });
    await expect(s.adapter.interpret(input())).rejects.toThrow("interpretation_rate_limited");
    expect(s.transport.call).not.toHaveBeenCalled();
  });
  it.each([
    ["extra key", { kind: "update", fields: { name: "א" }, id: 5 }], ["null name", { kind: "update", fields: { name: null } }],
    ["unknown kind", { kind: "save" }], ["empty fields", { kind: "update", fields: {} }], ["string", "update"], ["array", []],
    ["unknown field", { kind: "update", fields: { type: "private" } }], ["numeric phone", { kind: "update", fields: { phone: 501234567 } }],
  ])("rejects malformed candidate (%s) and retains the failed attempt", async (_n, bad) => {
    const s = setup(bad);
    await expect(s.adapter.interpret(input())).rejects.toThrow("invalid_interpretation");
    expect(s.ledger.fail).toHaveBeenCalledTimes(1);
    expect(s.ledger.settle).not.toHaveBeenCalled();
  });
  it("times out a transport that ignores abort and keeps the reservation counted", async () => {
    const s = setup();
    s.transport.call.mockImplementation(() => new Promise(() => undefined));
    await expect(s.adapter.interpret(input())).rejects.toThrow("interpretation_timeout");
    expect(s.ledger.fail).toHaveBeenCalledTimes(1);
  });
  it("blocks the ledger on a provider rate limit", async () => {
    const s = setup();
    s.transport.call.mockRejectedValue(Object.assign(new Error("x"), { code: "provider_rate_limited", retryAfterMs: 5000 }));
    await expect(s.adapter.interpret(input())).rejects.toThrow();
    expect(s.ledger.block).toHaveBeenCalledWith(1, 7000);
  });
  it("rechecks scope after the response", async () => {
    const s = setup();
    s.scope.mockReturnValueOnce(true).mockReturnValueOnce(true).mockReturnValue(false);
    await expect(s.adapter.interpret(input())).rejects.toThrow("interpretation_disabled");
    expect(s.ledger.fail).toHaveBeenCalledTimes(1);
  });
  it("advertises only shapes the strict decoder accepts, with placeholders replaced by real strings", () => {
    for (const shape of CUSTOMER_INTERPRET_SHAPES) {
      const filled = JSON.parse(JSON.stringify(shape).replace("<שם הלקוח כפי שנאמר>", "דני דמה").replace("<טלפון כפי שנאמר>", "050-0000000").replace("<מייל כפי שנאמר>", "fake@example.invalid"));
      expect(parseCustomerInterpretation(filled)).not.toBeNull();
    }
    expect(CUSTOMER_INTERPRET_SYSTEM).not.toMatch(/SQL/u);
  });
});

describe("model candidates still pass through the unchanged reducer", () => {
  const run = (raw: unknown, text: string, state = create(ctx)) => apply(state, parseCustomerInterpretation(raw), text, state.revision, ctx, catalog);
  it("accepts a literal multi-field free sentence", () => {
    const r = run({ kind: "update", fields: { name: "דני דמה", email: "fake@example.invalid" } }, "תוסיף לקוח חדש דני דמה, המייל שלו fake@example.invalid");
    expect(r.outcome).toBe("updated");
    expect(r.state.fields).toEqual({ name: "דני דמה", email: "fake@example.invalid" });
    expect(r.preview.saved).toBe(false);
  });
  it("fails closed on a value the user never wrote (invented or normalized)", () => {
    expect(run({ kind: "update", fields: { name: "דני כהן" } }, "תוסיף לקוח דני דמה").outcome).toBe("rejected");
    expect(run({ kind: "update", fields: { phone: "0501234567" } }, "הטלפון 050 123 4567").outcome).toBe("rejected");
  });
  it("keeps duplicate-name blocking and strict natural cancel behavior", () => {
    expect(run({ kind: "update", fields: { name: "לקוח דמה קיים" } }, "לקוח דמה קיים").preview.issues).toEqual(["duplicate_name"]);
    expect(run({ kind: "cancel" }, "עזוב, לא צריך").outcome).toBe("rejected");
    expect(run({ kind: "cancel" }, "בטל את ההצעה").outcome).toBe("cancelled");
  });
  it("rejects an injected instruction smuggled as extra keys or a save kind", () => {
    expect(parseCustomerInterpretation({ kind: "update", fields: { name: "א" }, save: true })).toBeNull();
    expect(run(null, "x").outcome).toBe("rejected");
  });
});

describe("CustomerProposalService interpreter selection", () => {
  const state = create(ctx);
  const svc = (interp?: unknown) => new (CustomerProposalService as any)(null, null, interp) as any;
  const turn = { content: "שם: לקוח דמה חדש", clientMessageId: "k", expectedRevision: 0 };
  it("uses the fixed fake when no interpreter is provided or it is disabled", async () => {
    expect(await svc().candidate(turn, state, ctx)).toEqual({ kind: "update", fields: { name: "לקוח דמה חדש" } });
    const off = { enabled: jest.fn().mockReturnValue(false), interpret: jest.fn() };
    expect(await svc(off).candidate(turn, state, ctx)).toEqual({ kind: "update", fields: { name: "לקוח דמה חדש" } });
    expect(off.interpret).not.toHaveBeenCalled();
  });
  it("uses the interpreter when enabled and fails closed to null on error, timeout or late disable", async () => {
    const ok = { enabled: () => true, interpret: jest.fn().mockResolvedValue({ kind: "clarify" }) };
    expect(await svc(ok).candidate(turn, state, ctx)).toEqual({ kind: "clarify" });
    expect(ok.interpret.mock.calls[0][0].state).not.toBe(state);
    const bad = { enabled: () => true, interpret: jest.fn().mockRejectedValue(new Error("boom")) };
    expect(await svc(bad).candidate(turn, state, ctx)).toBeNull();
    let n = 0;
    const late = { enabled: () => ++n === 1, interpret: jest.fn().mockResolvedValue({ kind: "clarify" }) };
    expect(await svc(late).candidate(turn, state, ctx)).toBeNull();
  });
  it("a null candidate is rejected by the reducer without changing state", () => {
    const r = apply(state, null, turn.content, 0, ctx, catalog);
    expect(r.outcome).toBe("rejected");
    expect(r.state).toBe(state);
  });
});

describe("Nest wiring keeps the interpreter optional", () => {
  const base = [CustomerProposalService, { provide: DataSource, useValue: {} }, { provide: CustomerProposalFixture, useValue: {} }];
  it("resolves with no interpreter provider (as the app module is today)", async () => {
    const m = await Test.createTestingModule({ providers: base }).compile();
    expect((m.get(CustomerProposalService) as any).interpreter).toBeUndefined();
  });
  it("injects a provided interpreter", async () => {
    const fake = { enabled: () => false, interpret: jest.fn() };
    const m = await Test.createTestingModule({ providers: [...base, { provide: CUSTOMER_INTERPRETER, useValue: fake }] }).compile();
    expect((m.get(CustomerProposalService) as any).interpreter).toBe(fake);
  });
});
