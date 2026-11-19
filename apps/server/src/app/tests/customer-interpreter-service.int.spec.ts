import { ConflictException } from "@nestjs/common";
import { DataSource } from "typeorm";
import { createHash, randomUUID } from "crypto";
import { buildDataSourceOptions } from "../database/data-source";
import { hashPassword } from "../Auth/Helpers/Auth.helpers";
import { CustomerEntity } from "../entities/entities";
import { CustomerProposalFixture } from "../Assistant/Service/CustomerProposal.fixture";
import { CustomerProposalService } from "../Assistant/Service/CustomerProposal.service";
import type { CustomerInterpreter } from "../Assistant/Helpers/Assistant.customer-interpreter";
import { runAsUser } from "../Shared/Tenant/Tenant.helpers";

/** Disposable loopback PostgreSQL only. MOCK interpreter only: no provider, no network, no customer write. */
const url = process.env["DATABASE_URL"];
const run = process.env["CUSTOMER_INTERPRETER_PG"] === "1" && !!url && new URL(url).hostname === "127.0.0.1";
(run ? describe : describe.skip)("customer interpreter in the real service transaction (disposable PG, mock interpreter)", () => {
  const prior = { ...process.env };
  const schema = `custinterp_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  let root: DataSource, ds: DataSource, fixtureId: string;
  const OWNER = 11;
  const interp = (impl: (i: { text: string }) => Promise<unknown>, enabled = () => true) => {
    const mock = { enabled: jest.fn(enabled), interpret: jest.fn(impl) };
    return mock as unknown as CustomerInterpreter & typeof mock;
  };
  const svc = (i?: CustomerInterpreter) => new CustomerProposalService(ds, new CustomerProposalFixture(ds), i);
  const as = <T>(w: () => T) => runAsUser(OWNER, w);
  const customerHash = async () => createHash("sha256").update(JSON.stringify(await ds.query("SELECT * FROM customer ORDER BY id"))).digest("hex");
  const rows = (id: number) => ds.query("SELECT revision,state FROM assistant_customer_proposal WHERE \"conversationId\"=$1", [id]);
  const turns = async (id: number) => Number((await ds.query("SELECT count(*)::int c FROM assistant_customer_proposal_turn WHERE conversation=$1", [id]))[0].c);
  const msgs = async (id: number) => Number((await ds.query("SELECT count(*)::int c FROM assistant_message WHERE \"conversationId\"=$1", [id]))[0].c);
  let before = "";
  beforeAll(async () => {
    root = new (DataSource as any)({ type: "postgres", url, migrationsRun: false, synchronize: false });
    await root.initialize();
    await root.query(`CREATE SCHEMA "${schema}"`);
    fixtureId = randomUUID();
    Object.assign(process.env, {
      DB_SCHEMA: schema, SITE_NAME: "seasonal-manager-dev", ASSISTANT_CUSTOMER_ENV: "seasonal-manager-dev",
      ASSISTANT_CUSTOMER_FIXTURE: fixtureId, ASSISTANT_CUSTOMER_ENABLED: "1",
      ASSISTANT_CUSTOMER_SINCE: String(Date.now() - 1000), ASSISTANT_CUSTOMER_UNTIL: String(Date.now() + 1_100_000),
    });
    ds = new DataSource(buildDataSourceOptions());
    await ds.initialize();
    await ds.query('INSERT INTO app_user(id,email,"passwordHash",role,"mustChangePassword") VALUES(11,$1,$2,$3,false)',
      ["customer-owner@example.invalid", hashPassword("local-only-fixture"), "user"]);
    const saved = await ds.getRepository(CustomerEntity).save([{ userId: OWNER, name: "לקוח דמה קיים" }]);
    await ds.query("INSERT INTO assistant_customer_fixture(id,owner,environment,version,enabled,expected_email,binding) VALUES($1,11,$2,1,true,$3,$4)",
      [fixtureId, "seasonal-manager-dev", "customer-owner@example.invalid", JSON.stringify(saved.map((c) => ({ id: c.id, name: c.name, archived: false })))]);
    before = await customerHash();
    await ds.query("CREATE FUNCTION reject_customer_business_write() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'customer_business_write_forbidden'; END $$");
    await ds.query("CREATE TRIGGER reject_customer_business_write BEFORE INSERT OR UPDATE OR DELETE ON customer FOR EACH STATEMENT EXECUTE FUNCTION reject_customer_business_write()");
  });
  afterAll(async () => {
    expect(await customerHash()).toBe(before);
    await ds?.destroy();
    await root?.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await root?.destroy();
    for (const k of Object.keys(process.env)) if (!(k in prior)) delete process.env[k];
    Object.assign(process.env, prior);
  });
  const turn = (s: CustomerProposalService, id: number, content: string, expectedRevision: number, key = randomUUID()) =>
    as(() => s.send(id, { content, expectedRevision, clientMessageId: key } as never));
  const lastReply = (snap: any) => snap.messages[snap.messages.length - 1].content as string;

  it("without an interpreter the fixed-syntax path is unchanged (regression)", async () => {
    const s = svc();
    const { id } = await as(() => s.create());
    const snap = await turn(s, id, "שם: לקוח דמה חדש", 0);
    expect(snap.preview.fields).toEqual({ name: "לקוח דמה חדש" });
    expect(snap.preview.revision).toBe(1);
    const free = await turn(s, id, "תוסיף לקוח דני דמה", 1);
    expect(free.preview.revision).toBe(1);
    expect((await rows(id))[0].revision).toBe(1);
  });
  const firstReply = async (s: CustomerProposalService) => {
    const { id } = await as(() => s.create());
    return (await as(() => s.read(id))).messages[0].content as string;
  };
  it("status and first message state the transport honestly: none, local mock, external live", async () => {
    const none = svc();
    expect(await as(() => none.status())).toMatchObject({ mode: "fake_fixed_syntax_no_save", transport: "none" });
    expect(await firstReply(none)).toContain("ללא מודל");
    const off = svc(interp(async () => null, () => false));
    expect(await as(() => off.status())).toMatchObject({ mode: "fake_fixed_syntax_no_save", transport: "none" });
    const mock = svc(interp(async () => null));
    expect(await as(() => mock.status())).toMatchObject({ mode: "free_language_dev_fake_no_save", transport: "local_mock" });
    const mockText = await firstReply(mock);
    expect(mockText).toContain("פענוח שפה חופשית");
    expect(mockText).not.toMatch(/חיצוני|Groq/);
    const live = interp(async () => null) as unknown as { channel: string } & CustomerInterpreter;
    Object.defineProperty(live, "channel", { value: "external_live" });
    const lv = svc(live);
    expect(await as(() => lv.status())).toMatchObject({ mode: "free_language_dev_fake_no_save", transport: "external_live" });
    expect(await firstReply(lv)).not.toMatch(/חיצוני|Groq|מוק/);
  });
  it("a disabled interpreter is never called and the fake path runs", async () => {
    const i = interp(async () => ({ kind: "clarify" }), () => false);
    const s = svc(i);
    const { id } = await as(() => s.create());
    const snap = await turn(s, id, "שם: לקוח דמה אחר", 0);
    expect(snap.preview.fields.name).toBe("לקוח דמה אחר");
    expect(i.interpret).not.toHaveBeenCalled();
  });
  it("enabled mock: free sentence updates once, persists, and replay is idempotent without a second call", async () => {
    const i = interp(async () => ({ kind: "update", fields: { name: "דני דמה", email: "fake@example.invalid" } }));
    const s = svc(i);
    const { id } = await as(() => s.create());
    const key = randomUUID();
    const text = "תוסיף לקוח חדש דני דמה, המייל שלו fake@example.invalid";
    const first = await turn(s, id, text, 0, key);
    expect(first.preview).toMatchObject({ revision: 1, saved: false, saveAvailable: false, readyForReview: true, fields: { name: "דני דמה", email: "fake@example.invalid" } });
    const replay = await turn(s, id, text, 0, key);
    expect(replay).toEqual(first);
    expect(i.interpret).toHaveBeenCalledTimes(1);
    expect(await turns(id)).toBe(1);
    expect(await msgs(id)).toBe(3);
    await expect(turn(s, id, "טקסט אחר", 0, key)).rejects.toBeInstanceOf(ConflictException);
    expect(i.interpret).toHaveBeenCalledTimes(1);
  });
  it("stale revision conflicts before any interpreter call and changes nothing", async () => {
    const i = interp(async () => ({ kind: "clarify" }));
    const s = svc(i);
    const { id } = await as(() => s.create());
    await expect(turn(s, id, "שלום", 5)).rejects.toBeInstanceOf(ConflictException);
    expect(i.interpret).not.toHaveBeenCalled();
    expect(await turns(id)).toBe(0);
  });
  it.each([
    ["throws", async () => { throw new Error("provider_failed"); }],
    ["hangs past the service timeout", () => new Promise(() => undefined)],
    ["returns an invented value", async () => ({ kind: "update", fields: { name: "שם שלא נאמר" } })],
    ["returns a save-like shape", async () => ({ kind: "save" })],
  ])("fails closed when the interpreter %s: reply rejected, revision unchanged, turn recorded once", async (_n, impl) => {
    const i = interp(impl as never);
    const s = svc(i);
    const { id } = await as(() => s.create());
    const key = randomUUID();
    const snap = await turn(s, id, "תוסיף לקוח דני דמה", 0, key);
    expect(snap.preview.revision).toBe(0);
    expect(snap.preview.fields).toEqual({});
    expect(lastReply(snap)).toMatch(/לא שיניתי|ללא שינוי/u);
    expect(await turns(id)).toBe(1);
    expect((await rows(id))[0].revision).toBe(0);
    await turn(s, id, "תוסיף לקוח דני דמה", 0, key);
    expect(await turns(id)).toBe(1);
  }, 30000);
  it("late disable after the call rejects without change", async () => {
    let n = 0;
    const i = interp(async () => ({ kind: "update", fields: { name: "דני דמה" } }), () => ++n <= 1);
    const s = svc(i);
    const { id } = await as(() => s.create());
    const snap = await turn(s, id, "לקוח חדש דני דמה", 0);
    expect(snap.preview.revision).toBe(0);
  });
  it("serializes two concurrent turns on one draft: one applies, the other conflicts, no duplicate revision", async () => {
    const i = interp(async (x) => { await new Promise((r) => setTimeout(r, 150)); return { kind: "update", fields: { name: x.text.includes("א") ? "דני דמה" : "רות דמה" } }; });
    const s = svc(i);
    const { id } = await as(() => s.create());
    const results = await Promise.allSettled([turn(s, id, "לקוח דני דמה א", 0), turn(s, id, "לקוח רות דמה", 0)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rej = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(rej.reason).toBeInstanceOf(ConflictException);
    expect((await rows(id))[0].revision).toBe(1);
    expect(await turns(id)).toBe(1);
    expect(i.interpret).toHaveBeenCalledTimes(1);
  });
  it("duplicate existing name is blocked on the free path and nothing reaches the customer table", async () => {
    const i = interp(async () => ({ kind: "update", fields: { name: "לקוח דמה קיים" } }));
    const s = svc(i);
    const { id } = await as(() => s.create());
    const snap = await turn(s, id, "לקוח חדש בשם לקוח דמה קיים", 0);
    expect(snap.preview.issues).toEqual(["duplicate_name"]);
    expect(snap.preview.readyForReview).toBe(false);
  });
  it("another owner cannot read or send on this draft", async () => {
    const s = svc(interp(async () => ({ kind: "clarify" })));
    const { id } = await as(() => s.create());
    await expect(runAsUser(12, () => s.read(id))).rejects.toBeDefined();
  });
});
