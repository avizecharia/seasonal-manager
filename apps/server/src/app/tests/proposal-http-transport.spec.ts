import {
  GroqProposalTransport,
  managedProposalInterpreter,
  proposalInterpretWindow,
  readProposalInterpretConfig,
} from "../Assistant/Helpers/GroqProposal.transport";
import { ProposalFixtureRegistry } from "../Assistant/Service/Proposal.fixture";
import { newProposal } from "../Assistant/Helpers/Assistant.order-proposal";
import { proposalFixture } from "../Assistant/Helpers/Assistant.proposal-fixture";
import { ProposalInterpretRequest } from "../Assistant/Helpers/Assistant.proposal-interpreter";
import {
  DEFAULT_MODEL,
  GROQ_URL,
} from "../Assistant/Helpers/GroqAssistant.engine";
const ctx = { ownerId: 11, conversationId: 23, draftId: "offline-http-test" };
const candidate = {
  changes: [{ kind: "add", product: "ענב דמה", cartons: 2 }],
};
const body: ProposalInterpretRequest = {
  model: DEFAULT_MODEL,
  messages: [
    { role: "system", content: "JSON only" },
    { role: "user", content: "שני קרטונים של ענב דמה" },
  ],
  temperature: 0,
  max_completion_tokens: 700,
  response_format: { type: "json_object" },
};
const response = (
  raw: unknown = {
    choices: [
      {
        finish_reason: "stop",
        message: { content: JSON.stringify(candidate) },
      },
    ],
  },
  status = 200,
  headers: Record<string, string> = {},
) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: (k: string) => headers[k] ?? null },
  text: jest.fn().mockResolvedValue(JSON.stringify(raw)),
  body: new ReadableStream<Uint8Array>({start(c){c.enqueue(Buffer.from(JSON.stringify(raw)));c.close();}}),
});
function env(): NodeJS.ProcessEnv {
  const now = Date.now();
  return {
    SITE_NAME: "seasonal-manager-dev",
    ASSISTANT_SAVE_ENV: "seasonal-manager-dev",
    ASSISTANT_SAVE_FIXTURE: "f8026430-9d4d-4835-8bc8-390feea54fbb",
    ASSISTANT_SAVE_ENABLED: "0",
    ASSISTANT_ENGINE_ENABLED: "0",
    ASSISTANT_INTERPRET_ENABLED: "1",
    ASSISTANT_INTERPRET_FREE_VERIFIED: "1",
    ASSISTANT_INTERPRET_ZDR_VERIFIED: "1",
    ASSISTANT_INTERPRET_OWNER: "11",
    ASSISTANT_INTERPRET_FIXTURE: "f8026430-9d4d-4835-8bc8-390feea54fbb",
    ASSISTANT_INTERPRET_SINCE: String(now - 1000),
    ASSISTANT_INTERPRET_UNTIL: String(now + 1000000),
    GROQ_API_KEY: "synthetic-mock-key-not-a-credential",
  };
}
function setup() {
  const e = env(),
    catalog = proposalFixture(11);
  Object.assign(catalog.packs[1], {
    product: "מוצר דמה אפס",
    grade: "רגיל",
    unitsPerCarton: 10,
    unitPrice: 0,
  });
  const registry = {
    configured: () => true,
    find: jest.fn().mockResolvedValue({
      owner: 11,
      id: "f8026430-9d4d-4835-8bc8-390feea54fbb",
      binding: { catalog },
    }),
    assertExclusive: jest.fn().mockResolvedValue(undefined),
  };
  const ledger = {
    reserve: jest.fn().mockResolvedValue({ ok: true, id: 1 }),
    settle: jest.fn().mockResolvedValue(undefined),
    fail: jest.fn().mockResolvedValue(undefined),
    block: jest.fn().mockResolvedValue(undefined),
  };
  const fetcher = jest.fn().mockResolvedValue(response());
  const interpreter = managedProposalInterpreter(
    ledger,
    registry as unknown as ProposalFixtureRegistry,
    () => e,
    fetcher,
  );
  return {
    e,
    catalog,
    registry,
    ledger,
    fetcher,
    interpreter,
    input: {
      text: "שני קרטונים של ענב דמה",
      context: ctx,
      state: newProposal(ctx),
      catalog,
    },
  };
}
describe("default-off managed proposal HTTP wiring", () => {
  it("defaults off with missing config and never implies old provider/save activation", () => {
    expect(readProposalInterpretConfig({}).enabled).toBe(false);
    expect(proposalInterpretWindow(11, {})).toBe(false);
    const e = env();
    expect(proposalInterpretWindow(11, e)).toBe(true);
    expect(proposalInterpretWindow(2, e)).toBe(false);
    expect(e.ASSISTANT_SAVE_ENABLED).toBe("0");
  });
  it.each([
    "SITE_NAME",
    "ASSISTANT_SAVE_ENV",
    "ASSISTANT_SAVE_FIXTURE",
    "ASSISTANT_INTERPRET_ENABLED",
    "ASSISTANT_INTERPRET_FREE_VERIFIED",
    "ASSISTANT_INTERPRET_ZDR_VERIFIED",
    "ASSISTANT_INTERPRET_OWNER",
    "ASSISTANT_INTERPRET_FIXTURE",
    "ASSISTANT_INTERPRET_SINCE",
    "ASSISTANT_INTERPRET_UNTIL",
    "GROQ_API_KEY",
  ])("missing %s prevents every external call", async (key) => {
    const s = setup();
    delete s.e[key];
    expect(s.interpreter.enabled(ctx)).toBe(false);
    await expect(s.interpreter.interpret(s.input)).rejects.toThrow("disabled");
    expect(s.fetcher).not.toHaveBeenCalled();
    expect(s.ledger.reserve).not.toHaveBeenCalled();
  });
  it.each(["ASSISTANT_ENGINE_ENABLED", "ASSISTANT_SAVE_ENABLED"])(
    "old path %s must be OFF",
    (key) => {
      const e = env();
      e[key] = "1";
      expect(proposalInterpretWindow(11, e)).toBe(false);
    },
  );
  it("requires exact fixture, owner, exclusive tenant and unchanged catalog before reserving", async () => {
    for (const mode of [
      "fixture",
      "owner",
      "catalog",
      "exclusive",
      "non-synthetic",
    ]) {
      const s = setup();
      if (mode === "fixture")
        s.registry.find.mockResolvedValue({
          owner: 11,
          id: "other",
          binding: { catalog: s.catalog },
        });
      if (mode === "owner")
        s.registry.find.mockResolvedValue({
          owner: 12,
          id: "f8026430-9d4d-4835-8bc8-390feea54fbb",
          binding: { catalog: s.catalog },
        });
      if (mode === "catalog") s.input.catalog = { ...s.catalog, customers: [] };
      if (mode === "non-synthetic")
        s.catalog.customers[0].name = "Unexpected real label";
      if (mode === "exclusive")
        s.registry.assertExclusive.mockRejectedValue(
          new Error("not_exclusive"),
        );
      await expect(s.interpreter.interpret(s.input)).rejects.toThrow();
      expect(s.fetcher).not.toHaveBeenCalled();
      expect(s.ledger.reserve).not.toHaveBeenCalled();
    }
  });
  it("sends only minimized JSON to fixed existing endpoint with no redirect or retry", async () => {
    const s = setup();
    await expect(s.interpreter.interpret(s.input)).resolves.toEqual(candidate);
    expect(s.fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = s.fetcher.mock.calls[0];
    expect(url).toBe(GROQ_URL);
    expect(init.redirect).toBe("error");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    const sent = JSON.parse(init.body);
    expect(sent.model).toBe(DEFAULT_MODEL);
    expect(sent.reasoning_effort).toBe("low");
    expect(sent.stream).toBe(false);
    expect(JSON.stringify(sent)).not.toMatch(
      /ownerId|conversationId|unitPrice|availableCartons|offline-http-test|tools|service_tier/u,
    );
    expect(s.ledger.settle).toHaveBeenCalledTimes(1);
  });
  it("429 blocks the shared ledger and never retries automatically", async () => {
    const s = setup();
    s.fetcher.mockResolvedValue(response({}, 429, { "retry-after": "90" }));
    const before = Date.now();
    await expect(s.interpreter.interpret(s.input)).rejects.toThrow(
      "rate_limited",
    );
    expect(s.fetcher).toHaveBeenCalledTimes(1);
    expect(s.ledger.block).toHaveBeenCalledWith(1, expect.any(Number));
    expect(s.ledger.block.mock.calls[0][1]).toBeGreaterThanOrEqual(
      before + 90000,
    );
    expect(s.ledger.settle).not.toHaveBeenCalled();
  });
  it("fails closed and retains counted attempt on auth or provider errors without reading body", async () => {
    for (const status of [401, 403, 500]) {
      const s = setup(),
        r = response({ private: "must-not-be-logged" }, status);
      s.fetcher.mockResolvedValue(r);
      await expect(s.interpreter.interpret(s.input)).rejects.toThrow(
        status === 500 ? "provider_failed" : "auth_failed",
      );
      expect(r.text).not.toHaveBeenCalled();
      expect(s.ledger.fail).toHaveBeenCalledWith(1);
      expect(s.fetcher).toHaveBeenCalledTimes(1);
    }
  });
  it("declines truncated output, tool calls, executable fields, multiple choices and malformed content", async () => {
    for (const raw of [
      {
        choices: [
          {
            finish_reason: "length",
            message: { content: JSON.stringify(candidate) },
          },
        ],
      },
      {
        choices: [
          {
            finish_reason: "stop",
            message: { content: JSON.stringify(candidate), tool_calls: [{}] },
          },
        ],
      },
      {
        choices: [
          {
            finish_reason: "stop",
            message: { content: '{"changes":[{"kind":"save"}]}' },
          },
        ],
      },
      { choices: [] },
      {
        choices: [{ finish_reason: "stop", message: { content: "bad-json" } }],
      },
    ]) {
      const s = setup();
      s.fetcher.mockResolvedValue(response(raw));
      await expect(s.interpreter.interpret(s.input)).rejects.toThrow();
      expect(s.ledger.settle).not.toHaveBeenCalled();
    }
  });
  it("default transport gate is false even if a key exists", async () => {
    const fetcher = jest.fn();
    await expect(
      new GroqProposalTransport(() => "fake", fetcher).call(
        body,
        new AbortController().signal,
      ),
    ).rejects.toThrow("disabled");
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("does not expose network error, key, response text or fabricated error instruction", async () => {
    const fetcher = jest
      .fn()
      .mockRejectedValue(new Error("SECRET-PRIVATE-ERROR"));
    const t = new GroqProposalTransport(
      () => "synthetic-private-key",
      fetcher,
      () => true,
    );
    await expect(t.call(body, new AbortController().signal)).rejects.toThrow(
      "transport_failed",
    );
  });
  it("chat-only interpretation window does not enable business confirmation", async () => {
    const prior = { ...process.env },
      s = setup();
    Object.assign(process.env, s.e);
    try {
      const registry = new ProposalFixtureRegistry({ manager: {} } as any);
      jest.spyOn(registry, "find").mockResolvedValue({
        id: "f8026430-9d4d-4835-8bc8-390feea54fbb",
        owner: 11,
        version: 3,
        enabled: false,
        binding: { catalog: s.catalog, packs: [] },
      });
      expect(await registry.source().enabled()).toBe(true);
      expect(registry.active(await registry.find())).toBe(false);
      await expect(registry.required()).rejects.toThrow("fake_save_disabled");
      delete process.env.ASSISTANT_INTERPRET_ENABLED;
      expect(await registry.source().enabled()).toBe(false);
    } finally {
      process.env = prior;
    }
  });
  it("a missing key, model change or already-aborted signal cannot make a request", async () => {
    const fetcher = jest.fn(),
      controller = new AbortController();
    await expect(
      new GroqProposalTransport(
        () => "",
        fetcher,
        () => true,
      ).call(body, controller.signal),
    ).rejects.toThrow("missing_key");
    const t = new GroqProposalTransport(
      () => "fake",
      fetcher,
      () => true,
    );
    await expect(
      t.call({ ...body, model: "other" }, controller.signal),
    ).rejects.toThrow("disabled");
    controller.abort();
    await expect(t.call(body, controller.signal)).rejects.toThrow("disabled");
    expect(fetcher).not.toHaveBeenCalled();
  });
});
