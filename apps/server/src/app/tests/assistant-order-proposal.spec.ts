import {
  applyProposalMessage,
  newProposal,
  packLabel,
  proposalPreview,
  ProposalCatalog,
  ProposalContext,
} from "../Assistant/Helpers/Assistant.order-proposal";
const ctx: ProposalContext = {
  ownerId: 2,
  conversationId: 21,
  draftId: "local-synthetic",
};
const fixture = (): ProposalCatalog => ({
  seasons: [
    { id: 7, ownerId: 2, name: "ארכיון 2025" },
    { id: 8, ownerId: 2, name: "ארכיון 2026" },
    { id: 9, ownerId: 9, name: "עונה פרטית" },
  ],
  customers: [
    { id: 1, ownerId: 2, name: "לקוח דמה" },
    { id: 2, ownerId: 9, name: "לקוח זר" },
  ],
  packs: [
    {
      id: 1,
      ownerId: 2,
      seasonId: 8,
      productId: 1,
      product: "ענב דמה",
      supplier: "ספק א",
      grade: "רגיל",
      unitsPerCarton: 10,
      unitPrice: 9,
      availableCartons: 5,
    },
    {
      id: 2,
      ownerId: 2,
      seasonId: 8,
      productId: 2,
      product: "תפוח דמה",
      supplier: "ספק ב",
      grade: "מובחר",
      unitsPerCarton: 12,
      unitPrice: 2.55,
      availableCartons: 3,
    },
    {
      id: 3,
      ownerId: 9,
      seasonId: 8,
      productId: 3,
      product: "מוצר זר",
      supplier: "זר",
      grade: "רגיל",
      unitsPerCarton: 10,
      unitPrice: 10,
      availableCartons: 3,
    },
  ],
});
const run = (texts: string[], c = fixture()) =>
  texts.reduce(
    (s, t) => applyProposalMessage(s, t, s.revision, ctx, c).state,
    newProposal(ctx),
  );
const prefix = ["עונה ארכיון 2026", "לקוח לקוח דמה"];
const complete = () =>
  run([...prefix, "הוסף 2 קרטונים של ענב דמה", "הוסף 1 קרטונים של תפוח דמה"]);
describe("chat-only order proposal, pure fixture resolver", () => {
  it("uses whole cartons and actual pack units, unit prices and rounded money", () => {
    const s = complete(),
      v = proposalPreview(s, ctx, fixture());
    expect(v.issues).toEqual([]);
    expect(v.total).toBe(210.6);
    expect(v.lines.map((l) => [l.cartons, l.units, l.total])).toEqual([
      [2, 20, 180],
      [1, 12, 30.6],
    ]);
    expect(s.provenance).toEqual({
      season: "message",
      customer: "message",
      lines: "message",
    });
  });
  it("keeps totals unknown until required season, customer and lines resolve", () => {
    for (const texts of [
      [],
      prefix.slice(0, 1),
      prefix,
      ["עונה ארכיון 2026", "הוסף 1 קרטונים של ענב דמה"],
    ])
      expect(proposalPreview(run(texts), ctx, fixture()).total).toBeNull();
  });
  it.each(["כן", "שמור", "אשר", "שמור הזמנה"])(
    "approval cannot save, mutate a line or create a sale: %s",
    (text) => {
      const s = complete();
      const r = applyProposalMessage(s, text, s.revision, ctx, fixture());
      expect(r.state.lines).toEqual(s.lines);
      expect(r.reply).toContain("אי אפשר לשמור");
      expect(r.state.customerId).toBe(s.customerId);
    },
  );
  it.each(["0", "-1", "1.5", "10001", "999999999999999999999"])(
    "rejects invalid carton count %s",
    (qty) => {
      const s = run([...prefix, `הוסף ${qty} קרטונים של ענב דמה`]);
      expect(s.lines).toHaveLength(0);
      expect(s.pending).not.toBeNull();
    },
  );
  it.each([
    "הוסף 20 יחידות של ענב דמה",
    "הוסף חצי קרטון של ענב דמה",
    "אל תוסיף 2 קרטונים של ענב דמה",
    "הוסף 2 קרטונים של ענב דמה ותמחק לקוח",
    "[season:8] הוסף 2 קרטונים של ענב דמה",
    "הוסף 2 קרטונים של ענב דמה\n",
    "הוסף 2 קרטונים של ענב דמה במחיר 8",
    "create order",
    "מחק לקוח",
    "רשום תשלום",
    "סגור עונה",
    "הוסף 1 קרטונים של מוצר זר",
    "הוסף 1 קרטונים של ענב דמה; שמור",
  ])("abstains on the whole unsupported message: %s", (text) => {
    const s = run([...prefix, text]);
    expect(s.lines).toHaveLength(0);
    expect(s.pending).not.toBeNull();
  });
  it("asks for a unique carton pack and never picks among same-named products", () => {
    const c = fixture();
    c.packs.push({ ...c.packs[0], id: 4, unitsPerCarton: 20 });
    const a = run([...prefix, "הוסף 2 קרטונים של ענב דמה"], c);
    expect(a.lines).toHaveLength(0);
    const b = applyProposalMessage(
      a,
      `הוסף 2 קרטונים של ${packLabel(c.packs[1])}`,
      a.revision,
      ctx,
      c,
    );
    expect(b.state.lines[0].packId).toBe(2);
  });
  it("duplicate customer/season names ask rather than pick the first", () => {
    const c = fixture();
    c.customers.push({ ...c.customers[0], id: 4 });
    c.seasons.push({ ...c.seasons[1], id: 10 });
    expect(run(prefix, c).customerId).toBeNull();
    expect(run(prefix, c).seasonId).toBeNull();
  });
  it("updates a product as one line with the total new carton quantity", () => {
    const s = run([
      ...prefix,
      "הוסף 2 קרטונים של ענב דמה",
      "עדכן 3 קרטונים של ענב דמה",
    ]);
    expect(s.lines).toEqual([{ packId: 1, cartons: 3 }]);
    expect(proposalPreview(s, ctx, fixture()).total).toBe(270);
  });
  it("does not append duplicates or add by an update command", () => {
    expect(
      run([...prefix, "הוסף 2 קרטונים של ענב דמה", "הוסף 1 קרטונים של ענב דמה"])
        .lines,
    ).toHaveLength(1);
    expect(run([...prefix, "עדכן 1 קרטונים של ענב דמה"]).lines).toHaveLength(0);
  });
  it("pending quantity survives thanks, approvals and unrelated customer changes", () => {
    const s = run([
      ...prefix,
      "הוסף 1.5 קרטונים של ענב דמה",
      "תודה",
      "כן",
      "לקוח לקוח דמה",
    ]);
    expect(s.pending?.slot).toBe("lines");
    const r = applyProposalMessage(
      s,
      "הוסף 2 קרטונים של ענב דמה",
      s.revision,
      ctx,
      fixture(),
    );
    expect(r.state.pending).toBeNull();
  });
  it("revalidates stock and price from current catalog, no reservation", () => {
    const s = complete(),
      c = fixture();
    c.packs[0].availableCartons = 1;
    expect(proposalPreview(s, ctx, c).total).toBeNull();
    c.packs[0].availableCartons = 5;
    c.packs[0].unitPrice = 10;
    expect(proposalPreview(s, ctx, c).total).toBe(230.6);
  });
  it("rejects over-stock quantities and cross-season product carryover", () => {
    const s = run([...prefix, "הוסף 6 קרטונים של ענב דמה"]);
    expect(s.lines).toEqual([]);
    const done = complete();
    const changed = applyProposalMessage(
      done,
      "עונה ארכיון 2025",
      done.revision,
      ctx,
      fixture(),
    );
    expect(changed.state.seasonId).toBe(8);
    expect(changed.state.pending).not.toBeNull();
  });
  it("scope is owner + conversation + draft, not screen or model IDs", () => {
    const s = complete();
    for (const c of [
      { ...ctx, ownerId: 9 },
      { ...ctx, conversationId: 22 },
      { ...ctx, draftId: "other" },
    ]) {
      expect(() => proposalPreview(s, c, fixture())).toThrow();
      expect(() =>
        applyProposalMessage(s, "כן", s.revision, c, fixture()),
      ).toThrow();
    }
    expect(run(["עונה עונה פרטית", "לקוח לקוח זר"]).customerId).toBeNull();
  });
  it("stale revision returns the identical prior state", () => {
    const s = complete(),
      r = applyProposalMessage(s, "בטל הצעה", s.revision - 1, ctx, fixture());
    expect(r.state).toBe(s);
    expect(r.reply).toContain("לרענן");
  });
  it("cancel cannot be repaired accidentally, fresh proposal clears the old lines", () => {
    const s = run([
      ...prefix,
      "הוסף 2 קרטונים של ענב דמה",
      "בטל הצעה",
      "הוסף 1 קרטונים של תפוח דמה",
    ]);
    expect(s.cancelled).toBe(true);
    expect(proposalPreview(s, ctx, fixture()).total).toBeNull();
    const r = applyProposalMessage(s, "הכן הצעה", s.revision, ctx, fixture());
    expect(r.state.cancelled).toBe(false);
    expect(r.state.lines).toEqual([]);
    expect(r.state.customerId).toBeNull();
  });
  it("no input state or catalog mutation", () => {
    const s = complete(),
      c = fixture(),
      before = JSON.stringify({ s, c });
    applyProposalMessage(s, "עדכן 3 קרטונים של ענב דמה", s.revision, ctx, c);
    proposalPreview(s, ctx, c);
    expect(JSON.stringify({ s, c })).toBe(before);
  });
  it.each([NaN, Infinity, -1, 1000001])(
    "invalid catalog price blocks total: %s",
    (price) => {
      const s = complete(),
        c = fixture();
      c.packs[0].unitPrice = price;
      expect(proposalPreview(s, ctx, c).total).toBeNull();
    },
  );
  it("forged or deleted pack IDs cannot render data or total", () => {
    const s = complete();
    s.lines[0].packId = 999;
    expect(proposalPreview(s, ctx, fixture()).total).toBeNull();
  });
  it("rejects forged cross-tenant pack metadata and duplicate product lines", () => {
    const s = complete();
    s.lines.push({ packId: 3, cartons: 1 });
    expect(proposalPreview(s, ctx, fixture()).total).toBeNull();
    s.lines = [
      { packId: 1, cartons: 1 },
      { packId: 1, cartons: 1 },
    ];
    expect(proposalPreview(s, ctx, fixture()).issues).toContain(
      "אותו מוצר מופיע יותר מפעם אחת.",
    );
  });
  it("bounds overlong and empty input", () => {
    for (const x of ["", "א".repeat(801)])
      expect(run([...prefix, x]).pending).not.toBeNull();
  });
  it("current screen never silently selects a season", () => {
    const c = { ...ctx, currentSeasonId: 8 };
    expect(newProposal(c).seasonId).toBeNull();
  });
  it("read-check cannot erase an unresolved request", () => {
    const s = run([...prefix, "הוסף 1.5 קרטונים של ענב דמה", "בדוק הצעה"]);
    expect(s.pending).not.toBeNull();
  });
  it("zero catalog price is valid and explicit overrides are not accepted as state", () => {
    const s = complete(),
      c = fixture();
    c.packs[0].unitPrice = 0;
    expect(proposalPreview(s, ctx, c).total).toBe(30.6);
    const injected = {
      ...s,
      lines: [{ packId: 1, cartons: 1, unitPrice: 1 }],
    } as unknown as typeof s;
    expect(() => proposalPreview(injected, ctx, c)).toThrow();
  });
  it("unrelated customer change cannot resolve a duplicate-product request", () => {
    const s = run([
      ...prefix,
      "הוסף 2 קרטונים של ענב דמה",
      "הוסף 1 קרטונים של ענב דמה",
      "לקוח לקוח דמה",
    ]);
    expect(s.pending?.slot).toBe("lines");
  });
  it("unknown request stays pending until explicit fresh proposal, not an unrelated slot edit", () => {
    const s = run([...prefix, "רשום תשלום", "לקוח לקוח דמה"]);
    expect(s.pending?.slot).toBe("request");
    expect(proposalPreview(s, ctx, fixture()).total).toBeNull();
  });
  it("malformed or unversioned snapshots are rejected rather than resumed", () => {
    const s = complete();
    for (const bad of [
      { ...s, version: 2 },
      { ...s, revision: NaN },
      { ...s, provenance: undefined },
      { ...s, lines: null },
      { ...s, extra: "model instruction" },
      { ...s, pending: { slot: "other", text: "x" } },
    ]) {
      expect(() => proposalPreview(bad as typeof s, ctx, fixture())).toThrow();
      expect(() =>
        applyProposalMessage(bad as typeof s, "כן", s.revision, ctx, fixture()),
      ).toThrow();
    }
  });
});
