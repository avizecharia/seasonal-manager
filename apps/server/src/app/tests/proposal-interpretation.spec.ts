import {
  applyProposalInterpretation as apply,
  parseProposalInterpretation as parse,
} from "../Assistant/Helpers/Assistant.proposal-interpretation";
import {
  newProposal,
  proposalPreview,
} from "../Assistant/Helpers/Assistant.order-proposal";
import { proposalFixture } from "../Assistant/Helpers/Assistant.proposal-fixture";
const ctx = {
  ownerId: 11,
  conversationId: 23,
  draftId: "local-interpretation",
};
const catalog = proposalFixture(11);
const sentence = "תכין ללקוח דמה בעונת דמה 2026 שני קרטונים של ענב דמה";
const change = {
  changes: [
    { kind: "add", product: "ענב דמה", cartons: 2 },
    { kind: "customer", name: "לקוח דמה" },
    { kind: "season", name: "עונת דמה 2026" },
  ],
};
const start = () => newProposal(ctx);
const ready = () => apply(start(), change, ctx, catalog, sentence).state;
describe("untrusted conversational proposal interpretation", () => {
  it("collects multiple slots atomically with one revision and server prices", () => {
    const s = start();
    const r = apply(s, change, ctx, catalog, sentence);
    expect(r.state.revision).toBe(1);
    expect(r.state.lines).toEqual([{ packId: 1, cartons: 2 }]);
    expect(proposalPreview(r.state, ctx, catalog).total).toBe(180);
    expect(s).toEqual(start());
  });
  it("corrects a prior line and removes it without a save action", () => {
    const s = ready();
    const u = apply(
      s,
      { changes: [{ kind: "update", product: "ענב דמה", cartons: 3 }] },
      ctx,
      catalog,
      "בעצם שלושה קרטונים",
    );
    expect(u.state.lines[0].cartons).toBe(3);
    const d = apply(
      u.state,
      { changes: [{ kind: "remove", product: "ענב דמה" }] },
      ctx,
      catalog,
      "תוריד את ענב הדמה",
    );
    expect(d.state.lines).toEqual([]);
  });
  it("does not partially apply an invalid batch", () => {
    const r = apply(
      start(),
      {
        changes: [
          { kind: "season", name: "עונת דמה 2026" },
          { kind: "customer", name: "לא קיים" },
        ],
      },
      ctx,
      catalog,
      "בקשה עם לקוח חסר",
    );
    expect(r.state.seasonId).toBeNull();
    expect(r.state.customerId).toBeNull();
    expect(r.state.pending).not.toBeNull();
  });
  it("explicit season in the sentence cannot be silently overridden", () => {
    const c = {
      ...catalog,
      seasons: [
        ...catalog.seasons,
        { id: 2, ownerId: 11, name: "עונת דמה 2025" },
      ],
    };
    const r = apply(
      start(),
      { changes: [{ kind: "season", name: "עונת דמה 2025" }] },
      ctx,
      c,
      "בעונת דמה 2026",
    );
    expect(r.state.seasonId).toBeNull();
    expect(r.state.pending).not.toBeNull();
  });
  it("uses explicit season before product resolution when interpretation omits it", () => {
    const r = apply(
      start(),
      { changes: [{ kind: "add", product: "ענב דמה", cartons: 2 }] },
      ctx,
      catalog,
      "בעונת דמה 2026 שני קרטונים של ענב דמה",
    );
    expect(r.state.seasonId).toBe(1);
    expect(r.state.lines).toHaveLength(1);
  });
  it("asks for ambiguous packs rather than choosing or converting", () => {
    const c = {
      ...catalog,
      packs: [
        ...catalog.packs,
        { ...catalog.packs[0], id: 3, unitsPerCarton: 20 },
      ],
    };
    const r = apply(
      ready(),
      { changes: [{ kind: "update", product: "ענב דמה", cartons: 3 }] },
      ctx,
      c,
      "שלושה קרטונים",
    );
    expect(r.state.lines).toEqual(ready().lines);
    expect(r.state.pending).not.toBeNull();
  });
  it.each([
    null,
    {},
    { changes: [] },
    { changes: [{ kind: "save" }] },
    { changes: [{ kind: "customer", name: "x", id: 1 }] },
    { changes: [{ kind: "add", product: "ענב דמה", cartons: 1, price: 1 }] },
    { changes: [{ kind: "add", product: "ענב דמה", cartons: 1.5 }] },
    { changes: [{ kind: "remove", product: "ענב דמה", cartons: 1 }] },
    { changes: [{ kind: "clarify", text: "model invented message" }] },
  ])("rejects malformed/foreign executable fields %#", (raw) => {
    expect(parse(raw)).toBeNull();
  });
  it("foreign catalog cannot provide an owned line", () => {
    const c = {
      ...catalog,
      packs: catalog.packs.map((p) => ({ ...p, ownerId: 99 })),
    };
    const r = apply(
      ready(),
      { changes: [{ kind: "update", product: "ענב דמה", cartons: 1 }] },
      ctx,
      c,
      "אחד",
    );
    expect(r.state.pending).not.toBeNull();
    expect(r.state.lines).toEqual(ready().lines);
  });
  it("yes/save cannot change fields even if interpretation suggests edits", () => {
    const r = apply(
      ready(),
      { changes: [{ kind: "update", product: "ענב דמה", cartons: 4 }] },
      ctx,
      catalog,
      "שמור",
    );
    expect(r.state.lines).toEqual(ready().lines);
    expect(r.reply).toContain("לא נשמר");
  });
  it("invalid scope is rejected before interpretation", () => {
    expect(() =>
      apply({ ...start(), ownerId: 99 }, change, ctx, catalog, sentence),
    ).toThrow();
  });
  it("cannot reopen a cancelled proposal through a line edit", () => {
    const s = ready();
    s.cancelled = true;
    const r = apply(
      s,
      { changes: [{ kind: "remove", product: "ענב דמה" }] },
      ctx,
      catalog,
      "הסר",
    );
    expect(r.state.cancelled).toBe(true);
    expect(r.state.lines).toEqual(s.lines);
  });
  it.each([
    [{ changes: [{ kind: "customer", name: "לקוח דמה" }] }, "תכין הצעה"],
    [{ changes: [{ kind: "season", name: "עונת דמה 2026" }] }, "תכין הצעה"],
    [
      { changes: [{ kind: "add", product: "תפוח דמה", cartons: 2 }] },
      "שני קרטונים של ענב דמה",
    ],
    [
      { changes: [{ kind: "add", product: "ענב דמה", cartons: 4 }] },
      "שני קרטונים של ענב דמה",
    ],
    [{ changes: [{ kind: "cancel" }] }, "אל תבטל את ההצעה"],
  ])("refuses catalog-valid but unsupported model claims %#", (raw, text) => {
    const r = apply(ready(), raw, ctx, catalog, text as string);
    expect(r.state.lines).toEqual(ready().lines);
    expect(r.state.customerId).toBe(ready().customerId);
    expect(r.state.cancelled).toBe(false);
    expect(r.state.pending).not.toBeNull();
  });
  it("rejects a model conversion from requested units to cartons", () => {
    const s = ready(),
      r = apply(
        s,
        { changes: [{ kind: "update", product: "ענב דמה", cartons: 3 }] },
        ctx,
        catalog,
        "בעצם שלוש יחידות",
      );
    expect(r.state.lines).toEqual(s.lines);
    expect(r.state.pending).not.toBeNull();
  });
  it("does not turn a negative request into a positive model quantity", () => {
    const s = ready(),
      r = apply(
        s,
        { changes: [{ kind: "update", product: "ענב דמה", cartons: 3 }] },
        ctx,
        catalog,
        "בעצם -3 קרטונים",
      );
    expect(r.state.lines).toEqual(s.lines);
    expect(r.state.pending).not.toBeNull();
  });
  it("multiple line edits or conflicting numeric evidence ask rather than guessing", () => {
    for (const [raw, text] of [
      [
        {
          changes: [
            { kind: "add", product: "ענב דמה", cartons: 2 },
            { kind: "add", product: "תפוח דמה", cartons: 3 },
          ],
        },
        "שני ענב דמה ושלושה תפוח דמה",
      ],
      [
        { changes: [{ kind: "update", product: "ענב דמה", cartons: 2 }] },
        "בעצם שניים ולא שלושה",
      ],
    ] as const) {
      const r = apply(ready(), raw, ctx, catalog, text);
      expect(r.state.lines).toEqual(ready().lines);
      expect(r.state.pending).not.toBeNull();
    }
  });
  it("cancel is exclusive and only changes proposal state", () => {
    expect(
      parse({
        changes: [{ kind: "cancel" }, { kind: "customer", name: "לקוח דמה" }],
      }),
    ).toBeNull();
    expect(
      apply(
        ready(),
        { changes: [{ kind: "cancel" }] },
        ctx,
        catalog,
        "בטל את ההצעה",
      ).state.cancelled,
    ).toBe(true);
  });
});
