import {
  managedProposalInterpreter,
  readProposalInterpretConfig,
  INTERPRET_EFFORT_SINCE,
} from "../Assistant/Helpers/GroqProposal.transport";
import { ProposalFixtureRegistry } from "../Assistant/Service/Proposal.fixture";
import { proposalFixture } from "../Assistant/Helpers/Assistant.proposal-fixture";
import { newProposal } from "../Assistant/Helpers/Assistant.order-proposal";
import {
  ProposalDiagnosticError,
  proposalFailureDiagnostic,
} from "../Assistant/Helpers/Assistant.proposal-diagnostics";
import { GroqProposalTransport } from "../Assistant/Helpers/GroqProposal.transport";
import { DEFAULT_MODEL } from "../Assistant/Helpers/GroqAssistant.engine";
import { ProposalInterpretRequest } from "../Assistant/Helpers/Assistant.proposal-interpreter";
const body: ProposalInterpretRequest = {
  model: DEFAULT_MODEL,
  messages: [
    { role: "system", content: "JSON only" },
    { role: "user", content: "fictional test" },
  ],
  temperature: 0,
  max_completion_tokens: 700,
  response_format: { type: "json_object" },
};
const valid = {
  choices: [
    {
      finish_reason: "stop",
      message: { content: JSON.stringify({ changes: [{ kind: "clarify" }] }) },
    },
  ],
};
const response = (raw: unknown = valid, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: () => null },
  body: new ReadableStream<Uint8Array>({start(c){c.enqueue(Buffer.from(JSON.stringify(raw)));c.close();}}), text: jest.fn(async () => JSON.stringify(raw)),
});
async function failure(r: ReturnType<typeof response>) {
  const fetcher = jest.fn(async () => r);
  try {
    await new GroqProposalTransport(
      () => "fictional-test-key",
      fetcher,
      () => true,
    ).call(body, new AbortController().signal);
    throw new Error("expected rejection");
  } catch (error) {
    return { diagnostic: proposalFailureDiagnostic(error), fetcher };
  }
}
describe("non-content proposal diagnostics", () => {
  it.each([400, 401, 403, 422, 429, 500, 503])(
    "records only a fixed category and validated HTTP status %s",
    async (status) => {
      const r = response({ private: "FICTIONAL-PRIVATE-RESPONSE" }, status),
        { diagnostic, fetcher } = await failure(r);
      expect(diagnostic).toEqual({
        event: "proposal_interpretation_failed",
        code:
          status === 429
            ? "provider_rate_limited"
            : status === 401 || status === 403
              ? "provider_auth_failed"
              : "provider_failed",
        httpStatus: status,
      });
      expect(r.text).not.toHaveBeenCalled();
      expect(fetcher).toHaveBeenCalledTimes(1);
    },
  );
  it.each([
    [{ choices: [] }, "invalid_response"],
    [
      {
        choices: [
          {
            finish_reason: "length",
            message: { content: "FICTIONAL-TRUNCATED" },
          },
        ],
      },
      "response_incomplete",
    ],
    [
      {
        choices: [
          {
            finish_reason: "stop",
            message: { content: "{}", tool_calls: [{}] },
          },
        ],
      },
      "response_tool_calls",
    ],
    [
      {
        choices: [
          { finish_reason: "stop", message: { content: "FICTIONAL-NOT-JSON" } },
        ],
      },
      "invalid_candidate_json",
    ],
    [
      {
        choices: [
          {
            finish_reason: "stop",
            message: { content: '{"changes":[{"kind":"not_an_action"}]}' },
          },
        ],
      },
      "invalid_candidate",
    ],
  ])(
    "distinguishes envelope, completion and schema failures without content",
    async (raw, code) => {
      const { diagnostic } = await failure(response(raw));
      expect(diagnostic).toEqual({
        event: "proposal_interpretation_failed",
        code,
      });
      expect(JSON.stringify(diagnostic)).not.toMatch(
        /FICTIONAL|not_an_action|content|choices/,
      );
    },
  );
  it("does not inspect plain error objects, getters, messages, stack or code claims", () => {
    const malicious = {
      get code() {
        throw new Error("must not read");
      },
      get message() {
        throw new Error("must not read");
      },
    };
    for (const error of [
      new Error("FICTIONAL-PRIVATE-KEY"),
      { code: "provider_failed", httpStatus: 400, body: "FICTIONAL-PRIVATE" },
      malicious,
      null,
      "FICTIONAL-PRIVATE",
    ])
      expect(proposalFailureDiagnostic(error)).toEqual({
        event: "proposal_interpretation_failed",
        code: "unexpected",
      });
  });
  it.each([-1, 0, 99, 600, NaN, Infinity, 400.5, "400"])(
    "rejects invalid HTTP metadata %s",
    (status) => {
      expect(
        proposalFailureDiagnostic(
          new ProposalDiagnosticError("provider_failed", status as number),
        ),
      ).toEqual({
        event: "proposal_interpretation_failed",
        code: "provider_failed",
      });
    },
  );
  it("runtime-sanitizes a forged code even when a caller evades the TS type", () => {
    const error = new ProposalDiagnosticError("FICTIONAL-PRIVATE" as any, 400);
    expect(error.message).toBe("invalid_interpretation");
    expect(proposalFailureDiagnostic(error)).toEqual({
      event: "proposal_interpretation_failed",
      code: "invalid_interpretation",
      httpStatus: 400,
    });
    (error as any).code = "FICTIONAL-PRIVATE";
    expect(proposalFailureDiagnostic(error).code).toBe("unexpected");
  });
  it("classifies response-body read failures without leaking the thrown error", async () => {
    const r = response();
    r.text.mockRejectedValue(new Error("FICTIONAL-PRIVATE-READER"));
    r.body = new ReadableStream<Uint8Array>({start(c){c.error(new Error("FICTIONAL-PRIVATE-READER"));}});
    const { diagnostic } = await failure(r);
    expect(diagnostic.code).toBe("response_read_failed");
    expect(JSON.stringify(diagnostic)).not.toContain("FICTIONAL");
  });
  it("classifies network failures without retaining a cause or raw error", async () => {
    const fetcher = jest
      .fn()
      .mockRejectedValue(new Error("FICTIONAL-PRIVATE-NETWORK"));
    try {
      await new GroqProposalTransport(
        () => "fictional-test-key",
        fetcher,
        () => true,
      ).call(body, new AbortController().signal);
      throw Error("expected failure");
    } catch (error) {
      expect(proposalFailureDiagnostic(error)).toEqual({
        event: "proposal_interpretation_failed",
        code: "transport_failed",
      });
      expect((error as Error).message).toBe("transport_failed");
      expect((error as any).cause).toBeUndefined();
    }
  });
});

describe("fixed cumulative effort budget", () => {
  it("does not reset the ledger counting anchor when an activation window changes", async () => {
    const now = Date.now();
    const e = {
      SITE_NAME: "seasonal-manager-dev",
      ASSISTANT_SAVE_ENV: "seasonal-manager-dev",
      ASSISTANT_SAVE_FIXTURE: "f8026430-9d4d-4835-8bc8-390feea54fbb",
      ASSISTANT_INTERPRET_FIXTURE: "f8026430-9d4d-4835-8bc8-390feea54fbb",
      ASSISTANT_INTERPRET_ENABLED: "1",
      ASSISTANT_INTERPRET_FREE_VERIFIED: "1",
      ASSISTANT_INTERPRET_ZDR_VERIFIED: "1",
      ASSISTANT_INTERPRET_OWNER: "11",
      ASSISTANT_INTERPRET_SINCE: String(now - 1000),
      ASSISTANT_INTERPRET_UNTIL: String(now + 60000),
      GROQ_API_KEY: "fictional-key",
    };
    const catalog = proposalFixture(11);
    Object.assign(catalog.packs[1], {
      product: "מוצר דמה אפס",
      grade: "רגיל",
      unitsPerCarton: 10,
      unitPrice: 0,
    });
    const registry = {
      configured: () => true,
      find: async () => ({
        owner: 11,
        id: e.ASSISTANT_SAVE_FIXTURE,
        binding: { catalog },
      }),
      assertExclusive: async () => {},
    };
    const ledger = {
      reserve: jest
        .fn()
        .mockResolvedValue({ ok: false, reason: "calls", retryAfterMs: 60000 }),
      settle: jest.fn(),
      fail: jest.fn(),
      block: jest.fn(),
    };
    const fetcher = jest.fn();
    const interpreter = managedProposalInterpreter(
      ledger,
      registry as unknown as ProposalFixtureRegistry,
      () => e,
      fetcher,
    );
    const context = { ownerId: 11, conversationId: 26, draftId: "offline" };
    for (const since of [now - 1000, now - 500]) {
      e.ASSISTANT_INTERPRET_SINCE = String(since);
      expect(readProposalInterpretConfig(e).budgetSince).toBe(
        INTERPRET_EFFORT_SINCE,
      );
      await expect(
        interpreter.interpret({
          text: "שני קרטונים של ענב דמה",
          context,
          state: newProposal(context),
          catalog,
        }),
      ).rejects.toThrow("rate_limited");
    }
    expect(ledger.reserve).toHaveBeenCalledTimes(2);
    for (const call of ledger.reserve.mock.calls)
      expect(call[2]).toEqual({ sinceMs: 1795081770318, maxCalls: 6 });
    expect(fetcher).not.toHaveBeenCalled();
    expect(ledger.settle).not.toHaveBeenCalled();
  });
});
