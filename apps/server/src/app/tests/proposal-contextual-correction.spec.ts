import {
  applyProposalInterpretation as apply,
  parseProposalInterpretation as parse,
} from "../Assistant/Helpers/Assistant.proposal-interpretation";
import {
  minimalProposalPayload,
  PROPOSAL_CONTEXTUAL_CORRECTION_EXAMPLE as example,
  PROPOSAL_INTERPRET_SYSTEM as prompt,
  StructuredProposalInterpreter,
} from "../Assistant/Helpers/Assistant.proposal-interpreter";
import { newProposal } from "../Assistant/Helpers/Assistant.order-proposal";
import { proposalFixture } from "../Assistant/Helpers/Assistant.proposal-fixture";
import {
  MAX_COMPLETION_TOKENS,
  PROMPT_TOKEN_CAP,
  promptTokenBound,
} from "../Assistant/Helpers/GroqAssistant.engine";
const ctx = {
  ownerId: 11,
  conversationId: 27,
  draftId: "local-contextual-correction",
};
const catalog = proposalFixture(11);
const text = "בעצם שלושה קרטונים";
const current = () => ({
  ...newProposal(ctx),
  revision: 1,
  seasonId: 1,
  customerId: 1,
  lines: [{ packId: 1, cartons: 2 }],
});
const genericQuestion = "מה תרצה להוסיף או לתקן בהצעה? לא שונו פרטי ההצעה.";
const update = example.result;

describe("offline quantity correction prompt contract, not model accuracy", () => {
  it("advertises the exact failed sentence with a strict contextual update, not add", () => {
    expect(example.message).toBe(text);
    expect(parse(update)).toEqual(update);
    expect(prompt).toContain(JSON.stringify(example));
    expect(update.changes[0].kind).toBe("update");
    expect(prompt).toContain("For unnamed quantity-only corrections");
    expect(prompt).toContain(
      "pending alone must not cause a clarification loop",
    );
  });
  it.each([false, true])(
    "locally accepts explicit correction at original or generic-pending state: %s",
    (pending) => {
      const state = current();
      if (pending) {
        state.revision = 2;
        state.pending = { slot: "request", text: genericQuestion };
      }
      const before = structuredClone(state);
      const result = apply(state, update, ctx, catalog, text);
      expect(result.state.lines).toEqual([{ packId: 1, cartons: 3 }]);
      expect(result.state.pending).toBeNull();
      expect(result.state.revision).toBe(state.revision + 1);
      expect(state).toEqual(before);
    },
  );
  it("includes the actual clarification question as data, not just an opaque pending slot", () => {
    const state = current();
    state.revision = 2;
    state.pending = { slot: "request", text: genericQuestion };
    const payload = minimalProposalPayload({
      text,
      context: ctx,
      state,
      catalog,
    });
    expect(payload.proposal.pending).toBe("request");
    expect(payload.proposal.pendingQuestion).toBe(genericQuestion);
    expect(payload.proposal.lines).toEqual(example.proposal.lines);
    expect(JSON.stringify(payload)).not.toMatch(
      /ownerId|draftId|conversationId|packId|unitPrice|availableCartons|provider|history/,
    );
  });
  it.each(["empty", "multiple", "pack", "conflicting", "units", "cancelled"])(
    "preserves reducer refusal of unsafe contextual update: %s",
    (mode) => {
      const state = current(),
        c = structuredClone(catalog);
      let message = text;
      if (mode === "empty") state.lines = [];
      if (mode === "multiple") state.lines.push({ packId: 2, cartons: 1 });
      if (mode === "pack") {
        c.packs.push({ ...c.packs[0], id: 3 });
      }
      if (mode === "conflicting") message = "בעצם שניים ולא שלושה קרטונים";
      if (mode === "units") message = "בעצם שלוש יחידות";
      if (mode === "cancelled") state.cancelled = true;
      const result = apply(state, update, ctx, c, message);
      expect(result.state.lines).toEqual(state.lines);
      expect(result.state.pending).not.toBeNull();
    },
  );
  it("keeps an unresolved clarification unchanged when the decoded model result is clarify", () => {
    const state = current();
    state.pending = { slot: "request", text: "איזו אריזה לבחור?" };
    const result = apply(
      state,
      { changes: [{ kind: "clarify" }] },
      ctx,
      catalog,
      text,
    );
    expect(result.state.lines).toEqual(state.lines);
    expect(result.state.pending).not.toBeNull();
  });
  it("fails closed before reservation or transport for an oversized pending question", async () => {
    const state = current();
    state.pending = { slot: "request", text: "שאלת הבהרה ארוכה ".repeat(600) };
    const ledger = { reserve: jest.fn(), settle: jest.fn(), fail: jest.fn(), block: jest.fn() };
    const transport = { call: jest.fn() };
    const interpreter = new StructuredProposalInterpreter(ledger, transport, () => ({enabled:true, owner:11, since:1000, until:1000000, model:"openai/gpt-oss-120b"}), () => true, () => 2000);
    await expect(interpreter.interpret({text, context:ctx, state, catalog})).rejects.toThrow("prompt_limit");
    expect(ledger.reserve).not.toHaveBeenCalled();
    expect(transport.call).not.toHaveBeenCalled();
  });
  it.each([false, true])(
    "fits strict prompt/shared-budget caps with original or actual generic-pending context: %s",
    async (pending) => {
      const state = current();
      if (pending) {
        state.revision = 2;
        state.pending = { slot: "request", text: genericQuestion };
      }
      const ledger = {
        reserve: jest.fn().mockResolvedValue({ ok: true, id: 1 }),
        settle: jest.fn(),
        fail: jest.fn(),
        block: jest.fn(),
      };
      const transport = { call: jest.fn().mockResolvedValue(update) };
      const interpreter = new StructuredProposalInterpreter(
        ledger,
        transport,
        () => ({
          enabled: true,
          owner: 11,
          since: 1000,
          until: 1000000,
          model: "openai/gpt-oss-120b",
        }),
        () => true,
        () => 2000,
      );
      await expect(
        interpreter.interpret({ text, context: ctx, state, catalog }),
      ).resolves.toEqual(update);
      const body = transport.call.mock.calls[0][0];
      expect(promptTokenBound(body.messages)).toBeLessThanOrEqual(
        PROMPT_TOKEN_CAP,
      );
      expect(ledger.reserve.mock.calls[0][0]).toBeLessThanOrEqual(
        PROMPT_TOKEN_CAP + MAX_COMPLETION_TOKENS,
      );
      expect(body.messages).toHaveLength(2);
      expect(
        JSON.parse(body.messages[1].content).proposal.pendingQuestion,
      ).toBe(pending ? genericQuestion : null);
      expect(body.model).toBe("openai/gpt-oss-120b");
      expect(body.response_format).toEqual({ type: "json_object" });
    },
  );
});
