import {
  CUSTOMER_CALL_CEILING, customerInterpretWindow, managedCustomerInterpreter, readCustomerInterpretConfig,
} from "../Assistant/Helpers/GroqCustomer.transport";
import { GROQ_URL } from "../Assistant/Helpers/GroqAssistant.engine";
import { newCustomerProposal } from "../Assistant/Helpers/Assistant.customer-proposal";

const FIX = "5c9e4a1e-2b7c-4c57-9d52-0a6c1a0b7e11";
const ctx = { ownerId: 11, conversationId: 23, draftId: "managed-test" };
const candidate = { kind: "update", fields: { name: "דני דמה" } };
function env(over: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const now = Date.now();
  return {
    SITE_NAME: "seasonal-manager-dev", ASSISTANT_CUSTOMER_ENV: "seasonal-manager-dev",
    ASSISTANT_CUSTOMER_ENABLED: "1", ASSISTANT_CUSTOMER_FIXTURE: FIX,
    ASSISTANT_CUSTOMER_INTERPRET_ENABLED: "1", ASSISTANT_CUSTOMER_INTERPRET_FREE_VERIFIED: "1",
    ASSISTANT_CUSTOMER_INTERPRET_ZDR_VERIFIED: "1", ASSISTANT_CUSTOMER_INTERPRET_FIXTURE: FIX,
    ASSISTANT_CUSTOMER_INTERPRET_OWNER: "11", ASSISTANT_CUSTOMER_INTERPRET_SINCE: String(now - 1000),
    ASSISTANT_CUSTOMER_INTERPRET_UNTIL: String(now + 1_000_000),
    ASSISTANT_CUSTOMER_INTERPRET_BUDGET_SINCE: String(now - 1000), ASSISTANT_CUSTOMER_INTERPRET_MAX_CALLS: "6",
    GROQ_API_KEY: "test-key-not-real", ...over,
  } as NodeJS.ProcessEnv;
}
const response = (content: unknown = candidate) => ({
  ok: true, status: 200, headers: { get: () => null },
  body: new ReadableStream<Uint8Array>({start(c){c.enqueue(Buffer.from(JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify(content) } }] })));c.close();}}), text: jest.fn().mockResolvedValue(JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify(content) } }] })),
});
function setup(e = env(), fixtureOver: object = {}) {
  const ledger = {
    reserve: jest.fn().mockResolvedValue({ ok: true, id: 1 }), settle: jest.fn().mockResolvedValue(undefined),
    fail: jest.fn().mockResolvedValue(undefined), block: jest.fn().mockResolvedValue(undefined),
  };
  const fixtures = {
    find: jest.fn().mockResolvedValue({ id: FIX, owner: 11, enabled: true, catalog: [{ ownerId: 11, name: "לקוח דמה", archived: false }], ...fixtureOver }),
    assertExclusive: jest.fn().mockResolvedValue(undefined),
  };
  const doFetch = jest.fn().mockResolvedValue(response());
  const interp = managedCustomerInterpreter(ledger, fixtures as never, () => e, doFetch as never);
  const input = { text: "תוסיף לקוח דני דמה", context: ctx, state: newCustomerProposal(ctx) };
  return { ledger, fixtures, doFetch, interp, input };
}
describe("managed customer interpreter gate (mock fetch only)", () => {
  it.each(['ASSISTANT_CUSTOMER_SAVE_ENABLED','ASSISTANT_CUSTOMER_SAVE_LOCAL'])('refuses reciprocal save flag %s without any fetch',async flag=>{
    const s=setup(env({[flag]:'1'}));expect(s.interp.enabled(ctx)).toBe(false);
    await expect(s.interp.interpret(s.input)).rejects.toThrow('interpretation_disabled');expect(s.doFetch).not.toHaveBeenCalled();expect(s.ledger.reserve).not.toHaveBeenCalled();
  });
  it("is off with an empty environment and never fetches or reserves", async () => {
    const s = setup({} as NodeJS.ProcessEnv);
    expect(s.interp.enabled(ctx)).toBe(false);
    await expect(s.interp.interpret(s.input)).rejects.toThrow("interpretation_disabled");
    expect(s.doFetch).not.toHaveBeenCalled();
    expect(s.ledger.reserve).not.toHaveBeenCalled();
  });
  it("happy path: one fixed-endpoint call, own cap/anchor, exclusivity checked, candidate returned", async () => {
    const e = env();
    const s = setup(e);
    expect(s.interp.enabled(ctx)).toBe(true);
    await expect(s.interp.interpret(s.input)).resolves.toEqual(candidate);
    expect(s.doFetch).toHaveBeenCalledTimes(1);
    expect(s.doFetch.mock.calls[0][0]).toBe(GROQ_URL);
    expect(s.ledger.reserve).toHaveBeenCalledWith(expect.any(Number), expect.any(Number),
      { sinceMs: Number(e["ASSISTANT_CUSTOMER_INTERPRET_BUDGET_SINCE"]), maxCalls: 6 });
    expect(s.fixtures.assertExclusive).toHaveBeenCalledTimes(1);
    const sent = JSON.parse(s.doFetch.mock.calls[0][1].body);
    expect(sent.messages[1].content).not.toMatch(/ownerId|catalog|23/);
  });
  it.each([
    ["site name", { SITE_NAME: "seasonal-manager" }], ["customer env", { ASSISTANT_CUSTOMER_ENV: "x" }],
    ["customer path disabled", { ASSISTANT_CUSTOMER_ENABLED: "0" }], ["interpret flag", { ASSISTANT_CUSTOMER_INTERPRET_ENABLED: "0" }],
    ["free not verified", { ASSISTANT_CUSTOMER_INTERPRET_FREE_VERIFIED: undefined }],
    ["zdr not verified", { ASSISTANT_CUSTOMER_INTERPRET_ZDR_VERIFIED: "0" }],
    ["engine on", { ASSISTANT_ENGINE_ENABLED: "1" }], ["proposal on", { ASSISTANT_PROPOSAL_ENABLED: "1" }],
    ["save on", { ASSISTANT_SAVE_ENABLED: "1" }], ["order interpreter on", { ASSISTANT_INTERPRET_ENABLED: "1" }],
    ["fixture mismatch", { ASSISTANT_CUSTOMER_INTERPRET_FIXTURE: "other" }], ["no key", { GROQ_API_KEY: "" }],
    ["no call cap", { ASSISTANT_CUSTOMER_INTERPRET_MAX_CALLS: undefined }], ["cap above ceiling", { ASSISTANT_CUSTOMER_INTERPRET_MAX_CALLS: String(CUSTOMER_CALL_CEILING + 1) }],
    ["no anchor", { ASSISTANT_CUSTOMER_INTERPRET_BUDGET_SINCE: undefined }],
    ["anchor after window start", { ASSISTANT_CUSTOMER_INTERPRET_BUDGET_SINCE: String(Date.now() + 5000) }],
    ["wrong owner", { ASSISTANT_CUSTOMER_INTERPRET_OWNER: "12" }],
    ["window over 20 minutes", { ASSISTANT_CUSTOMER_INTERPRET_UNTIL: String(Date.now() + 21 * 60_000) }],
    ["expired", { ASSISTANT_CUSTOMER_INTERPRET_UNTIL: String(Date.now() - 1) }],
  ])("refuses without any call: %s", async (_n, over) => {
    const s = setup(env(over));
    expect(s.interp.enabled(ctx)).toBe(false);
    await expect(s.interp.interpret(s.input)).rejects.toThrow();
    expect(s.doFetch).not.toHaveBeenCalled();
    expect(s.ledger.reserve).not.toHaveBeenCalled();
  });
  it("another owner is never enabled", () => {
    expect(setup().interp.enabled({ ...ctx, ownerId: 12 })).toBe(false);
    expect(customerInterpretWindow(12, env())).toBe(false);
  });
  it.each([
    ["wrong fixture id", { id: "other" }], ["wrong owner", { owner: 12 }], ["fixture db flag off", { enabled: false }],
  ])("refuses a drifted fixture (%s) before any provider call", async (_n, over) => {
    const s = setup(env(), over);
    await expect(s.interp.interpret(s.input)).rejects.toThrow("interpretation_fixture_mismatch");
    expect(s.doFetch).not.toHaveBeenCalled();
  });
  it("refuses when the fixture is unavailable or not exclusive", async () => {
    const a = setup(); a.fixtures.find.mockRejectedValue(new Error("x"));
    await expect(a.interp.interpret(a.input)).rejects.toThrow("fixture_unavailable");
    const b = setup(); b.fixtures.assertExclusive.mockRejectedValue(new Error("not exclusive"));
    await expect(b.interp.interpret(b.input)).rejects.toThrow("not exclusive");
    expect(a.doFetch).not.toHaveBeenCalled();
    expect(b.doFetch).not.toHaveBeenCalled();
  });
  it("refuses an order-shaped or malformed provider answer and keeps the attempt counted", async () => {
    const s = setup();
    s.doFetch.mockResolvedValue(response({ changes: [{ kind: "add", product: "ענב דמה", cartons: 2 }] }));
    await expect(s.interp.interpret(s.input)).rejects.toThrow();
    expect(s.ledger.fail).toHaveBeenCalledTimes(1);
    expect(s.ledger.settle).not.toHaveBeenCalled();
  });
  it("config reader never reads the order interpreter's variables", () => {
    const c = readCustomerInterpretConfig(env({ ASSISTANT_INTERPRET_SINCE: "1", ASSISTANT_INTERPRET_UNTIL: "2", ASSISTANT_INTERPRET_OWNER: "99" }));
    expect(c.owner).toBe(11);
    expect(c.enabled).toBe(true);
  });
});
