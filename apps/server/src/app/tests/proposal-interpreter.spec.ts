import { parseProposalInterpretation } from "../Assistant/Helpers/Assistant.proposal-interpretation";
import {
  StructuredProposalInterpreter,
  minimalProposalPayload,
  PROPOSAL_INTERPRET_SHAPES,
  PROPOSAL_INTERPRET_SYSTEM,
} from "../Assistant/Helpers/Assistant.proposal-interpreter";
import { newProposal } from "../Assistant/Helpers/Assistant.order-proposal";
import { proposalFixture } from "../Assistant/Helpers/Assistant.proposal-fixture";
const ctx = { ownerId: 11, conversationId: 23, draftId: "synthetic-test" };
const input = () => ({
  text: "בעונת דמה 2026 שני קרטונים של ענב דמה ללקוח דמה",
  context: ctx,
  state: newProposal(ctx),
  catalog: proposalFixture(11),
});
const candidate = {
  changes: [{ kind: "add", product: "ענב דמה", cartons: 2 }],
};
function setup() {
  const config = {
    enabled: true,
    owner: 11,
    since: 1000,
    until: 1100000,
    model: "openai/gpt-oss-120b",
  };
  const ledger = {
    reserve: jest.fn().mockResolvedValue({ ok: true, id: 1 }),
    settle: jest.fn().mockResolvedValue(undefined),
    fail: jest.fn().mockResolvedValue(undefined),
    block: jest.fn().mockResolvedValue(undefined),
  };
  const transport = { call: jest.fn().mockResolvedValue(candidate) };
  const scope = jest.fn().mockReturnValue(true);
  const adapter = new StructuredProposalInterpreter(
    ledger,
    transport,
    () => config,
    scope,
    () => 2000,
    10,
  );
  return { config, ledger, transport, scope, adapter };
}
describe("offline structured interpretation transport contract", () => {
  it("has no default enabled scope and emits no call", async () => {
    const s = setup();
    const adapter = new StructuredProposalInterpreter(
      s.ledger,
      s.transport,
      () => s.config,
    );
    await expect(adapter.interpret(input())).rejects.toThrow("disabled");
    expect(s.transport.call).not.toHaveBeenCalled();
    expect(s.ledger.reserve).not.toHaveBeenCalled();
  });
  it.each(["off", "owner", "future", "expired", "oversized", "scope"])(
    "refuses %s without a reservation or call",
    async (mode) => {
      const s = setup();
      if (mode === "off") s.config.enabled = false;
      if (mode === "owner") s.config.owner = 12;
      if (mode === "future") s.config.since = 3000;
      if (mode === "expired") s.config.until = 2000;
      if (mode === "oversized") s.config.until = 1300000;
      if (mode === "scope") s.scope.mockReturnValue(false);
      await expect(s.adapter.interpret(input())).rejects.toThrow("disabled");
      expect(s.ledger.reserve).not.toHaveBeenCalled();
      expect(s.transport.call).not.toHaveBeenCalled();
    },
  );
  it("reserves conservative shared token/call budget and returns strict candidate only", async () => {
    const s = setup();
    await expect(s.adapter.interpret(input())).resolves.toEqual(candidate);
    expect(s.ledger.reserve).toHaveBeenCalledWith(expect.any(Number), 2000, {
      sinceMs: 1000,
      maxCalls: 6,
    });
    const [tokens] = s.ledger.reserve.mock.calls[0];
    expect(tokens).toBeLessThanOrEqual(5500);
    expect(s.ledger.settle).toHaveBeenCalledWith(1, tokens);
    expect(s.transport.call.mock.calls[0][0].response_format).toEqual({
      type: "json_object",
    });
  });
  it("never calls when shared budget refuses", async () => {
    const s = setup();
    s.ledger.reserve.mockResolvedValue({
      ok: false,
      reason: "calls",
      retryAfterMs: 1,
    });
    await expect(s.adapter.interpret(input())).rejects.toThrow("rate_limited");
    expect(s.transport.call).not.toHaveBeenCalled();
  });
  it("times out even a transport that ignores abort, retaining its full ledger attempt", async () => {
    const s = setup();
    let signal: AbortSignal | undefined;
    s.transport.call.mockImplementation((_body, abort) => {
      signal = abort;
      return new Promise(() => {});
    });
    await expect(s.adapter.interpret(input())).rejects.toThrow("timeout");
    expect(signal?.aborted).toBe(true);
    expect(s.ledger.fail).toHaveBeenCalledWith(1);
    expect(s.ledger.settle).not.toHaveBeenCalled();
  });
  it("refuses malformed candidate and records failed attempt", async () => {
    const s = setup();
    s.transport.call.mockResolvedValue({ changes: [{ kind: "save" }] });
    await expect(s.adapter.interpret(input())).rejects.toThrow(
      "invalid_interpretation",
    );
    expect(s.ledger.fail).toHaveBeenCalledWith(1);
  });
  it("rechecks disabled scope after reservation and response", async () => {
    const s = setup();
    s.ledger.reserve.mockImplementation(async () => {
      s.config.enabled = false;
      return { ok: true, id: 1 };
    });
    await expect(s.adapter.interpret(input())).rejects.toThrow("disabled");
    expect(s.transport.call).not.toHaveBeenCalled();
    const r = setup();
    r.transport.call.mockImplementation(async () => {
      r.config.enabled = false;
      return candidate;
    });
    await expect(r.adapter.interpret(input())).rejects.toThrow("disabled");
    expect(r.ledger.settle).not.toHaveBeenCalled();
  });
  it("rejects oversized catalog before reservation", async () => {
    const s = setup(),
      i = input();
    i.catalog.customers = Array.from({ length: 500 }, (_, n) => ({
      id: n,
      ownerId: 11,
      name: "שם דמה ארוך " + n,
    }));
    await expect(s.adapter.interpret(i)).rejects.toThrow("prompt_limit");
    expect(s.ledger.reserve).not.toHaveBeenCalled();
  });
  it("whitelists only owned labels and current fields, excluding IDs/prices/stock and history", () => {
    const i = input();
    i.catalog.customers.push({
      id: 99,
      ownerId: 99,
      name: "foreign-private-name",
    });
    i.state.lines = [{ packId: 1, cartons: 2 }];
    i.state.seasonId = 1;
    const payload = minimalProposalPayload(i);
    expect(payload.proposal.lines[0]).toEqual({
      product: "ענב דמה",
      supplier: "ספק דמה",
      grade: "רגיל",
      unitsPerCarton: 10,
      cartons: 2,
    });
    expect(JSON.stringify(payload)).not.toMatch(
      /ownerId|conversationId|draftId|packId|unitPrice|availableCartons|foreign-private-name|synthetic-test/u,
    );
  });
});

describe("model instructions agree with the strict output decoder", () => {
  it.each(PROPOSAL_INTERPRET_SHAPES)(
    "every advertised output shape is strict valid JSON",
    (shape) => {
      const encoded = JSON.stringify(shape);
      expect(parseProposalInterpretation(JSON.parse(encoded))).toEqual(shape);
      expect(PROPOSAL_INTERPRET_SYSTEM).toContain(encoded);
    },
  );
  it("advertises all action discriminators and no unquoted pseudo-JSON fallback", () => {
    expect(PROPOSAL_INTERPRET_SHAPES.map((s) => s.changes[0].kind)).toEqual([
      "season",
      "customer",
      "add",
      "update",
      "remove",
      "cancel",
      "clarify",
    ]);
    expect(PROPOSAL_INTERPRET_SYSTEM).toContain(
      '{"changes":[{"kind":"clarify"}]}',
    );
    expect(PROPOSAL_INTERPRET_SYSTEM).not.toContain("{kind:clarify}");
    expect(PROPOSAL_INTERPRET_SYSTEM).not.toContain("season/name");
  });
  it.each([
    { changes: [{ season: "עונת דמה 2026" }] },
    { changes: [{ kind: "add", product: "ענב דמה", cartons: "2" }] },
    {
      changes: [
        { kind: "add", product: "ענב דמה", cartons: 2, supplier: null },
      ],
    },
    { changes: [{ kind: "clarify", reason: "ambiguous" }] },
    { changes: [{ kind: "save" }] },
    { result: { changes: [{ kind: "clarify" }] } },
  ])("does not relax strict validation for plausible model variants", (raw) => {
    expect(parseProposalInterpretation(raw)).toBeNull();
  });
  it("sends the exact instructed contract with no extra business data or tools", async () => {
    const s = setup();
    await s.adapter.interpret(input());
    const body = s.transport.call.mock.calls[0][0];
    expect(body.messages[0]).toEqual({
      role: "system",
      content: PROPOSAL_INTERPRET_SYSTEM,
    });
    expect(body.response_format).toEqual({ type: "json_object" });
    expect(JSON.parse(body.messages[1].content)).toEqual(
      minimalProposalPayload(input()),
    );
    expect(JSON.stringify(body)).not.toMatch(
      /ownerId|conversationId|unitPrice|availableCartons|service_tier|"tools"/,
    );
  });
});
