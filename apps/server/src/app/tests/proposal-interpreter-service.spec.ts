import { ProposalDiagnosticError } from "../Assistant/Helpers/Assistant.proposal-diagnostics";
import { DataSource } from "typeorm";
import { OrderProposalService } from "../Assistant/Service/OrderProposal.service";
import { ProposalInterpreter } from "../Assistant/Helpers/Assistant.proposal-interpretation";
import { newProposal } from "../Assistant/Helpers/Assistant.order-proposal";
import { proposalFixture } from "../Assistant/Helpers/Assistant.proposal-fixture";
import { runAsUser } from "../Shared/Tenant/Tenant.helpers";
const ctx = { ownerId: 11, conversationId: 23, draftId: "offline-only" };
function setup(interpreter?: ProposalInterpreter) {
  const m = {
    query: jest.fn().mockResolvedValue([]),
    save: jest.fn().mockResolvedValue({}),
    create: jest.fn((_entity, row) => row),
    update: jest.fn().mockResolvedValue({}),
  };
  const ds = {
    transaction: async (fn: (m: unknown) => unknown) => fn(m),
  } as unknown as DataSource;
  const service = new OrderProposalService(ds, undefined, interpreter);
  const state = newProposal(ctx);
  jest.spyOn(service, "enabled").mockReturnValue(true);
  jest
    .spyOn(service as any, "owned")
    .mockImplementation(async () => ({ state, ctx }));
  jest.spyOn(service as any, "catalog").mockReturnValue(proposalFixture(11));
  jest
    .spyOn(service as any, "snapshot")
    .mockImplementation(async (_m, _id, state) => state);
  const send = (text: string, rev = 0) =>
    runAsUser(11, () =>
      service.send(23, {
        clientMessageId: "00000000-0000-4000-8000-000000000001",
        expectedRevision: rev,
        content: text,
      }),
    );
  return { m, service, state, send };
}
describe("proposal send seam with offline interpreters", () => {
  it.each([
    [
      new ProposalDiagnosticError("provider_failed", 400),
      {
        event: "proposal_interpretation_failed",
        code: "provider_failed",
        httpStatus: 400,
      },
    ],
    [
      new Error("FICTIONAL-PRIVATE-KEY-OR-RESPONSE"),
      { event: "proposal_interpretation_failed", code: "unexpected" },
    ],
  ])(
    "logs only safe diagnostic metadata while preserving the same no-op failure reply",
    async (error, expected) => {
      const s = setup({
        enabled: () => true,
        interpret: jest.fn().mockRejectedValue(error),
      });
      const log = jest
        .spyOn((s.service as any).diagnostics, "warn")
        .mockImplementation(() => {});
      const r = (await s.send("הוסף 2 קרטונים של ענב דמה")) as any;
      expect(r.lines).toEqual([]);
      expect(r.seasonId).toBeNull();
      expect(log.mock.calls).toEqual([[expected]]);
      expect(JSON.stringify(log.mock.calls)).not.toMatch(
        /FICTIONAL|stack|content|owner|conversation|credential/,
      );
      expect(
        s.m.save.mock.calls.some((call) =>
          JSON.stringify(call).includes("FICTIONAL-PRIVATE"),
        ),
      ).toBe(false);
      log.mockRestore();
    },
  );
  it("preserves the original parser by default", async () => {
    const s = setup();
    const r = (await s.send("עונה עונת דמה 2026")) as any;
    expect(r.seasonId).toBe(1);
    expect(r.revision).toBe(1);
  });
  it("disabled injected interpreter cannot be called", async () => {
    const interpreter = { enabled: jest.fn(() => false), interpret: jest.fn() };
    const s = setup(interpreter);
    await s.send("עונה עונת דמה 2026");
    expect(interpreter.interpret).not.toHaveBeenCalled();
  });
  it("applies multi-slot mock response to chat state only", async () => {
    const interpreter = {
      enabled: () => true,
      interpret: jest.fn().mockResolvedValue({
        changes: [
          { kind: "season", name: "עונת דמה 2026" },
          { kind: "customer", name: "לקוח דמה" },
          { kind: "add", product: "ענב דמה", cartons: 2 },
        ],
      }),
    };
    const s = setup(interpreter);
    const r = (await s.send(
      "תכין בעונת דמה 2026 שני קרטונים של ענב דמה ללקוח דמה",
    )) as any;
    expect(r.lines).toEqual([{ packId: 1, cartons: 2 }]);
    expect(r.revision).toBe(1);
    expect(s.state.lines).toEqual([]);
    const sql = s.m.query.mock.calls.map((c) => c[0]).join(" ");
    expect(sql).not.toMatch(
      /INSERT INTO (sale|transaction|customer|supplier)|UPDATE (sale|carton)/iu,
    );
    expect(sql).toContain("UPDATE assistant_order_proposal");
  });
  it("interpreter receives defensive state/catalog copies", async () => {
    const interpreter = {
      enabled: () => true,
      interpret: jest.fn(async (input) => {
        input.state.lines.push({ packId: 999, cartons: 20 });
        input.catalog.packs[0].unitPrice = 0;
        return { changes: [{ kind: "clarify" }] };
      }),
    };
    const s = setup(interpreter);
    const r = (await s.send("משהו")) as any;
    expect(r.lines).toEqual([]);
    expect(s.state.lines).toEqual([]);
  });
  it("provider failure changes no proposal fields and does not fall through to writes", async () => {
    const s = setup({
      enabled: () => true,
      interpret: jest.fn().mockRejectedValue(new Error("offline")),
    });
    const r = (await s.send("הוסף 2 קרטונים של ענב דמה")) as any;
    expect(r.lines).toEqual([]);
    expect(r.pending).not.toBeNull();
  });
  it("rechecks scope after interpretation", async () => {
    let on = true;
    const s = setup({
      enabled: () => on,
      interpret: async () => {
        on = false;
        return { changes: [{ kind: "season", name: "עונת דמה 2026" }] };
      },
    });
    const r = (await s.send("עונת דמה 2026")) as any;
    expect(r.seasonId).toBeNull();
  });
  it("idempotent replay and stale revision never reach interpreter", async () => {
    const interpreter = { enabled: () => true, interpret: jest.fn() };
    const s = setup(interpreter);
    s.m.query.mockResolvedValueOnce([{ content: "retry" }]);
    await s.send("retry");
    expect(interpreter.interpret).not.toHaveBeenCalled();
    await expect(s.send("new", 1)).rejects.toThrow();
    expect(interpreter.interpret).not.toHaveBeenCalled();
  });
  it("bounds a hung injected interpreter at the service seam", async () => {
    jest.useFakeTimers();
    try {
      const s = setup({
        enabled: () => true,
        interpret: () => new Promise(() => {}),
      });
      const pending = s.send("משהו");
      await jest.advanceTimersByTimeAsync(9501);
      const r = (await pending) as any;
      expect(r.pending).not.toBeNull();
      expect(r.lines).toEqual([]);
    } finally {
      jest.useRealTimers();
    }
  });
});
