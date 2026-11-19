import {
  applyCustomerProposalInterpretation as apply,
  customerProposalPreview as preview,
  newCustomerProposal as create,
  type CustomerProposal,
} from "../Assistant/Helpers/Assistant.customer-proposal";
import { createCustomerSchema } from "@seasonal-manager/shared-types";

const ctx = { ownerId: 11, conversationId: 23, draftId: "customer-local-only" };
const catalog = [
  { ownerId: 11, name: "לקוח דמה קיים", archived: false },
  { ownerId: 11, name: "לקוח דמה בארכיון", archived: true },
  { ownerId: 12, name: "לקוח דמה זר", archived: false },
];
const start = () => create(ctx);
const update = (state: CustomerProposal, fields: object, text: string) =>
  apply(state, { kind: "update", fields }, text, state.revision, ctx, catalog);
const named = () => update(start(), { name: "לקוח דמה חדש" }, "תכין לקוח בשם לקוח דמה חדש").state;

describe("local-only customer proposal contract, deterministic fake interpretations", () => {
  it("starts unsaved with a missing-name question and no save capability", () => {
    expect(preview(start(), ctx, catalog)).toEqual({
      revision: 0, fields: {}, readyForReview: false, saved: false, saveAvailable: false,
      issues: ["missing_name"], question: "מה שם הלקוח החדש?",
    });
  });
  it("collects name and optional contacts in a fake multi-field conversation turn", () => {
    const s = start();
    const result = update(s, { name: "לקוח דמה חדש", phone: "050-0000000", email: "fake@example.invalid" },
      "צור לקוח בשם לקוח דמה חדש, טלפון 050-0000000 ומייל fake@example.invalid");
    expect(result.outcome).toBe("updated");
    expect(result.state.revision).toBe(1);
    expect(result.preview.readyForReview).toBe(true);
    expect(result.preview.saved).toBe(false);
    expect(result.preview.saveAvailable).toBe(false);
    expect(s).toEqual(start());
    expect(createCustomerSchema.validate(result.state.fields).error).toBeUndefined();
  });
  it("collects contacts before name, then answers the actual missing-name question", () => {
    const s = update(start(), { email: "fake@example.invalid" }, "המייל fake@example.invalid").state;
    expect(preview(s, ctx, catalog).issues).toEqual(["missing_name"]);
    const result = update(s, { name: "לקוח דמה חדש" }, "לקוח דמה חדש");
    expect(result.preview.readyForReview).toBe(true);
    expect(result.state.fields.email).toBe("fake@example.invalid");
  });
  it("does not require phone or email or silently default a customer type", () => {
    expect(preview(named(), ctx, catalog).readyForReview).toBe(true);
    expect(named().fields).toEqual({ name: "לקוח דמה חדש" });
  });
  it("corrects the name and preserves contacts without mutating prior snapshots", () => {
    const old = update(named(), { email: "fake@example.invalid" }, "המייל fake@example.invalid").state;
    const result = update(old, { name: "לקוח דמה מתוקן" }, "בעצם השם לקוח דמה מתוקן");
    expect(result.state.fields).toEqual({ name: "לקוח דמה מתוקן", email: "fake@example.invalid" });
    expect(old.fields.name).toBe("לקוח דמה חדש");
    expect(result.state.revision).toBe(old.revision + 1);
  });
  it.each([
    ["phone", "050-0000000", "מחק את הטלפון"],
    ["email", "fake@example.invalid", "הסר את המייל"],
  ])("clears only the explicitly named optional %s field", (field, value, text) => {
    const old = update(named(), { [field]: value }, value).state;
    const result = update(old, { [field]: null }, text);
    expect(result.outcome).toBe("updated");
    expect(result.state.fields[field as "phone" | "email"]).toBeUndefined();
    expect(old.fields[field as "phone" | "email"]).toBe(value);
    expect(result.preview.readyForReview).toBe(true);
  });
  it("refuses invented clearing and wrong contact targets", () => {
    const old = update(named(), { email: "fake@example.invalid" }, "fake@example.invalid").state;
    for (const text of ["כן", "מחק את הטלפון", "אל תמחק את המייל"]) {
      expect(update(old, { email: null }, text).state).toBe(old);
    }
  });
  it.each(["לקוח דמה קיים", "לקוח דמה בארכיון"])("blocks duplicate %s without merging or disclosing the conflicting record", (name) => {
    const result = update(start(), { name }, name);
    expect(result.preview.issues).toEqual(["duplicate_name"]);
    expect(result.preview.readyForReview).toBe(false);
    expect(Object.keys(result.preview).sort()).toEqual([
      "fields", "issues", "question", "readyForReview", "revision", "saveAvailable", "saved",
    ]);
  });
  it("uses conservative normalized local duplicate checks", () => {
    const s = update(start(), { name: "Example Name" }, "Example Name").state;
    expect(preview(s, ctx, [{ ownerId: 11, name: "example   name", archived: false }]).issues)
      .toEqual(["duplicate_name"]);
  });
  it("blocks ambiguous duplicate catalogs without picking either record", () => {
    const s = named();
    const result = preview(s, ctx, [
      { ownerId: 11, name: s.fields.name!, archived: false },
      { ownerId: 11, name: s.fields.name!, archived: true },
    ]);
    expect(result.issues).toEqual(["duplicate_name"]);
    expect(result.readyForReview).toBe(false);
  });
  it("renames a blocked proposal and removes the duplicate issue", () => {
    const s = update(start(), { name: "לקוח דמה קיים" }, "לקוח דמה קיים").state;
    expect(update(s, { name: "לקוח דמה שונה" }, "לקוח דמה שונה").preview.readyForReview).toBe(true);
  });
  it("does not leak another owner's matching name through a duplicate signal", () => {
    const result = update(start(), { name: "לקוח דמה זר" }, "לקוח דמה זר");
    expect(result.preview.issues).toEqual([]);
  });
  it("rechecks catalog at preview time rather than trusting an old ready flag", () => {
    const s = named();
    expect(preview(s, ctx, []).readyForReview).toBe(true);
    expect(preview(s, ctx, [{ ownerId: 11, name: s.fields.name!, archived: false }]).readyForReview).toBe(false);
  });
  it("same values are no-op, not a new revision", () => {
    const old = named();
    const result = update(old, { name: old.fields.name }, old.fields.name!);
    expect(result.state).toBe(old);
    expect(result.outcome).toBe("unchanged");
  });
  it("clarifies without a pending-question loop or altering existing data", () => {
    const s = start();
    expect(apply(s, { kind: "clarify" }, "לא יודע", 0, ctx, catalog).preview.question).not.toBeNull();
    const ready = named();
    const result = apply(ready, { kind: "clarify" }, "שנה משהו", ready.revision, ctx, catalog);
    expect(result.state).toBe(ready);
    expect(result.reply).toContain("איזה פרט");
    expect(result.preview.question).toBeNull();
  });
  it("refuses stale and non-integer revisions", () => {
    const s = named();
    for (const rev of [0, -1, 1.5, NaN, Infinity]) {
      expect(apply(s, { kind: "update", fields: { name: "לקוח דמה אחר" } }, "לקוח דמה אחר", rev, ctx, catalog).state).toBe(s);
    }
  });
  it.each(["ownerId", "conversationId", "draftId"])("rejects crossed %s", (key) => {
    const mismatch = { ...ctx, [key]: key === "draftId" ? "other" : 99 };
    expect(() => preview(named(), mismatch, catalog)).toThrow("scope_or_state");
  });
  it.each([
    { kind: "save" }, { kind: "confirm" }, { kind: "restore" }, { kind: "merge" },
    { kind: "update", fields: { name: "לקוח דמה", ownerId: 12 } },
    { kind: "update", fields: { name: "לקוח דמה", type: "retail" } },
    { kind: "update", fields: {} },
    { kind: "update", fields: { name: null } },
    { kind: "update", fields: { name: "לקוח דמה" }, save: true },
    { kind: "cancel", fields: {} }, null, [], "create customer",
  ])("refuses unsupported/unknown interpretation %j", (raw) => {
    const s = start();
    expect(apply(s, raw, "לקוח דמה", 0, ctx, catalog).state).toBe(s);
  });
  it.each([
    { name: "א" }, { name: "א".repeat(101) },
    { phone: "not a phone" }, { phone: "+972" },
    { email: "not-email" }, { email: "x".repeat(201) + "@example.invalid" },
  ])("reuses existing invalid-field validation for %j", (fields) => {
    const old = named();
    expect(update(old, fields, Object.values(fields).join(" ")).state).toBe(old);
  });
  it("does not partially apply a mixed valid/invalid batch", () => {
    const old = named();
    const result = update(old, { name: "לקוח דמה אחר", email: "bad-email" }, "לקוח דמה אחר bad-email");
    expect(result.state).toBe(old);
  });
  it("rejects interpreter-invented or substring-only name values", () => {
    const old = named();
    for (const text of ["לקוח אחר", "לקוח דמהחדש"]) {
      expect(update(old, { name: "לקוח דמה" }, text).state).toBe(old);
    }
  });
  it("preview copies cannot mutate source fields", () => {
    const old = named();
    const view = preview(old, ctx, catalog);
    view.fields.name = "שינוי חיצוני";
    expect(old.fields.name).toBe("לקוח דמה חדש");
  });
  it("cancels only on explicit request, never deletes a customer, cannot reopen", () => {
    const old = named();
    expect(apply(old, { kind: "cancel" }, "אל תבטל", old.revision, ctx, catalog).state).toBe(old);
    const result = apply(old, { kind: "cancel" }, "בטל את ההצעה", old.revision, ctx, catalog);
    expect(result.outcome).toBe("cancelled");
    expect(result.preview.readyForReview).toBe(false);
    expect(result.preview.saved).toBe(false);
    expect(update(result.state, { name: "לקוח דמה אחר" }, "לקוח דמה אחר").state).toBe(result.state);
  });
  it("refuses oversized/empty/control text without changes", () => {
    const old = named();
    for (const text of ["", " ", "x".repeat(2001), "לקוח\u0000דמה"]) {
      expect(update(old, { name: "לקוח דמה אחר" }, text).state).toBe(old);
    }
  });
  it("fails closed for malformed state, catalog and invalid context", () => {
    expect(() => create({ ...ctx, ownerId: 0 })).toThrow();
    expect(() => preview({ ...named(), save: true } as CustomerProposal, ctx, catalog)).toThrow();
    expect(() => preview({ ...named(), revision: -1 }, ctx, catalog)).toThrow();
    expect(() => preview(named(), ctx, [{ ownerId: 0, name: "לקוח דמה", archived: false }])).toThrow();
    expect(() => preview(named(), ctx, [{ ownerId: 11, name: "לקוח דמה", archived: false, email: "private@example.invalid" } as never])).toThrow();
    expect(() => preview(named(), ctx, Array(1001).fill(catalog[0]))).toThrow();
  });
  it("round-trips a local snapshot and continues a correction without a database", () => {
    const before = update(named(), { email: "fake@example.invalid" }, "fake@example.invalid").state;
    const restored = JSON.parse(JSON.stringify(before)) as CustomerProposal;
    expect(preview(restored, ctx, catalog)).toEqual(preview(before, ctx, catalog));
    const result = update(restored, { phone: "050-0000000" }, "הטלפון 050-0000000");
    expect(result.state.fields.email).toBe("fake@example.invalid");
    expect(result.state.fields.phone).toBe("050-0000000");
    expect(result.state.revision).toBe(before.revision + 1);
    expect(result.preview.saved).toBe(false);
  });
  it("keeps explicitly missing contact fields absent instead of inventing defaults", () => {
    const result = update(start(), { name: "לקוח דמה חדש" }, "לקוח דמה חדש");
    expect(Object.keys(result.preview.fields).includes("phone")).toBe(false);
    expect(Object.keys(result.preview.fields).includes("email")).toBe(false);
  });
  it("fails closed at the revision ceiling", () => {
    const old = { ...named(), revision: 9999 };
    expect(update(old, { name: "לקוח דמה אחר" }, "לקוח דמה אחר").state).toBe(old);
  });
});

describe('Hebrew lamed name literal evidence, deterministic candidates only',()=>{
 it.each(['תשנה את השם ללקוח דמה קיים','ללקוח דמה קיים','השם הוא: ללקוח דמה קיים.'])('reaches duplicate preview for %s',text=>{
  const r=update(named(),{name:'לקוח דמה קיים'},text);
  expect(r.outcome).toBe('updated');expect(r.preview.issues).toEqual(['duplicate_name']);
  expect(r.preview.question).toBe('כבר קיים לקוח בשם הזה. מה השם השונה של הלקוח החדש?');
  expect(r.preview.saveAvailable).toBe(false);
 });
 it.each(['מללקוח דמה קיים','ללקוח דמה קיימים','ללקוח דמה קייםנוסף','הללקוח דמה קיים'])('rejects embedded-word candidate in %s',text=>{
  const before=named(),r=update(before,{name:'לקוח דמה קיים'},text);expect(r.outcome).toBe('rejected');expect(r.state).toEqual(before);
 });
 it('permits a new Hebrew name with one prefix, but does not change phone/email boundaries',()=>{
  expect(update(named(),{name:'יעקב דמה'},'תשנה ליעקב דמה').state.fields.name).toBe('יעקב דמה');
  expect(update(named(),{email:'fake@example.invalid'},'לfake@example.invalid').outcome).toBe('rejected');
  expect(update(named(),{phone:'050-0000000'},'ל050-0000000').outcome).toBe('rejected');
 });
});
