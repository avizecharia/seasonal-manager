import { AddChatOrderProposal1763600001000 } from "../database/1763600001000-AddChatOrderProposal";
import { Test } from "@nestjs/testing";
import { INestApplication } from "@nestjs/common";
import { DataSource } from "typeorm";
import { Client } from "pg";
import { randomUUID } from "crypto";
import { hashPassword } from "../Auth/Helpers/Auth.helpers";
import { UserEntity } from "../entities/entities";
import { ASSISTANT_ENGINE } from "../Assistant/Helpers/Assistant.engine";
import { OrderProposalService } from "../Assistant/Service/OrderProposal.service";
import { runAsUser } from "../Shared/Tenant/Tenant.helpers";
const url = process.env["DATABASE_URL"];
(url ? describe : describe.skip)(
  "durable proposal HTTP with real auth middleware and disposable PostgreSQL",
  () => {
    let app: INestApplication,
      ds: DataSource,
      base: string,
      cookie: string,
      foreignCookie: string;
    const schema = `proposal_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
    const prior = { ...process.env };
    const req = async (path: string, body?: unknown, auth = cookie) => {
      const r = await fetch(base + path, {
        method: body === undefined ? "GET" : "POST",
        headers: {
          ...(auth ? { cookie: auth } : {}),
          "content-type": "application/json",
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return {
        status: r.status,
        body: await r.json().catch(() => null),
        cookie: r.headers.get("set-cookie")?.split(";")[0] ?? "",
      };
    };
    const create = () => req("/assistant/proposals", {});
    const send = (
      id: number,
      content: string,
      revision: number,
      key = randomUUID(),
    ) =>
      req(`/assistant/proposals/${id}/messages`, {
        content,
        expectedRevision: revision,
        clientMessageId: key,
      });
    beforeAll(async () => {
      Object.assign(process.env, {
        DB_SCHEMA: schema,
        AUTH_SECRET: "proposal-local-auth-fixture-1234567890",
        ASSISTANT_PROPOSAL_DEPLOY_CONTEXT: "production",
        SITE_NAME: "seasonal-manager-dev",
        ASSISTANT_ENGINE_ENABLED: "0",
        ASSISTANT_PROPOSAL_ENABLED: "1",
        ASSISTANT_PROPOSAL_USER_ID: "2",
        ASSISTANT_PROPOSAL_SINCE: String(Date.now() - 1000),
        ASSISTANT_PROPOSAL_UNTIL: String(Date.now() + 1100000),
        SEED_DEMO: "false",
      });
      const pg = new Client({ connectionString: url });
      await pg.connect();
      await pg.query(`CREATE SCHEMA "${schema}"`);
      await pg.end();
      const { AppModule } = await import("../app.module");
      const mod = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();
      app = mod.createNestApplication();
      app.setGlobalPrefix("api");
      await app.listen(0, "127.0.0.1");
      ds = app.get(DataSource);
      base = (await app.getUrl()) + "/api";
      for (const id of [2, 3])
        await ds.getRepository(UserEntity).save({
          id,
          email: `proposal${id}@example.test`,
          passwordHash: hashPassword("synthetic-local-only"),
          role: "user",
          mustChangePassword: false,
        });
      cookie = (
        await req(
          "/auth/login",
          { email: "proposal2@example.test", password: "synthetic-local-only" },
          "",
        )
      ).cookie;
      foreignCookie = (
        await req(
          "/auth/login",
          { email: "proposal3@example.test", password: "synthetic-local-only" },
          "",
        )
      ).cookie;
      expect(cookie).toContain("sid=");
      expect(foreignCookie).toContain("sid=");
    }, 60000);
    afterAll(async () => {
      await app?.close();
      const c = new Client({ connectionString: url });
      await c.connect();
      await c.query(`DROP SCHEMA "${schema}" CASCADE`);
      await c.end();
      process.env = prior;
    });
    it("unauthenticated request gets 401, foreign account no proposal capability, engine stays OFF", async () => {
      expect((await req("/assistant/proposals", {}, "")).status).toBe(401);
      expect(
        (await req("/assistant/proposals", {}, foreignCookie)).status,
      ).toBe(503);
      expect((await req("/assistant/status")).body).toEqual({ enabled: false });
    });
    it("creates, edits, reloads and lists a durable separate chat, without business or ledger writes", async () => {
      const before = await business();
      const c = await create();
      expect(c.status).toBe(201);
      expect(c.body.kind).toBe("order_proposal");
      let revision = 0;
      for (const text of [
        "עונה עונת דמה 2026",
        "לקוח לקוח דמה",
        "הוסף 2 קרטונים של ענב דמה",
        "הוסף 1 קרטונים של תפוח דמה",
        "כן",
        "שמור",
      ]) {
        const r = await send(c.body.id, text, revision++);
        expect(r.status).toBe(201);
      }
      const r = await req(`/assistant/proposals/${c.body.id}`);
      expect(r.body.preview.total).toBe(210.6);
      expect(r.body.messages).toHaveLength(13);
      expect(JSON.stringify(r.body)).not.toMatch(
        /providerContent|draftId|ownerId|catalogVersion|packId/,
      );
      expect(
        (await req("/assistant/conversations")).body.some(
          (x: { id: number; kind: string }) =>
            x.id === c.body.id && x.kind === "order_proposal",
        ),
      ).toBe(true);
      expect(await business()).toEqual(before);
    });
    it("offline interpreter persists reviewed chat edits and replays without business writes", async () => {
      const before = await business();
      const interpreter = {
        enabled: () => true,
        interpret: jest
          .fn()
          .mockResolvedValueOnce({
            changes: [
              { kind: "season", name: "עונת דמה 2026" },
              { kind: "customer", name: "לקוח דמה" },
              { kind: "add", product: "ענב דמה", cartons: 2 },
            ],
          })
          .mockResolvedValueOnce({
            changes: [{ kind: "update", product: "ענב דמה", cartons: 3 }],
          }),
      };
      const service = new OrderProposalService(ds, undefined, interpreter);
      const c = await create(),
        id = c.body.id,
        key = randomUUID();
      const input = {
        content: "תכין ללקוח דמה בעונת דמה 2026 שני קרטונים של ענב דמה",
        clientMessageId: key,
        expectedRevision: 0,
      };
      const first = await runAsUser(2, () => service.send(id, input));
      expect(first.preview.total).toBe(180);
      expect(first.preview.revision).toBe(1);
      expect(
        (await runAsUser(2, () => service.send(id, input))).preview,
      ).toEqual(first.preview);
      expect(interpreter.interpret).toHaveBeenCalledTimes(1);
      const corrected = await runAsUser(2, () =>
        service.send(id, {
          content: "בעצם שלושה קרטונים",
          clientMessageId: randomUUID(),
          expectedRevision: 1,
        }),
      );
      expect(corrected.preview.total).toBe(270);
      expect(corrected.preview.revision).toBe(2);
      const reloaded = await req(`/assistant/proposals/${id}`);
      expect(reloaded.body.preview).toEqual(corrected.preview);
      expect(reloaded.body.messages).toHaveLength(5);
      expect(await business()).toEqual(before);
    });
    it("offline interpreter result cannot escape final gate rollback", async () => {
      const c = await create(),
        before = await business();
      const interpreter = {
        enabled: () => true,
        interpret: jest
          .fn()
          .mockResolvedValue({
            changes: [{ kind: "season", name: "עונת דמה 2026" }],
          }),
      };
      const service = new OrderProposalService(ds, undefined, interpreter);
      let gates = 0;
      jest.spyOn(service, "enabled").mockImplementation(() => ++gates === 1);
      await expect(
        runAsUser(2, () =>
          service.send(c.body.id, {
            content: "בעונת דמה 2026",
            clientMessageId: randomUUID(),
            expectedRevision: 0,
          }),
        ),
      ).rejects.toThrow();
      expect(interpreter.interpret).toHaveBeenCalledTimes(1);
      const reloaded = await req(`/assistant/proposals/${c.body.id}`);
      expect(reloaded.body.preview.revision).toBe(0);
      expect(reloaded.body.messages).toHaveLength(1);
      expect(await business()).toEqual(before);
    });
    async function business() {
      return ds.query(
        `SELECT (SELECT count(*) FROM sale) AS sales,(SELECT count(*) FROM box) AS boxes,(SELECT count(*) FROM payment) AS payments,(SELECT count(*) FROM assistant_token_ledger) AS ledger`,
      );
    }
    it("retry does not duplicate writes, altered reuse fails and cross-mode rejects", async () => {
      const c = await create(),
        id = c.body.id,
        key = randomUUID();
      const a = await send(id, "עונה עונת דמה 2026", 0, key);
      expect((await send(id, "עונה עונת דמה 2026", 0, key)).body).toEqual(
        a.body,
      );
      expect((await send(id, "כן", 0, key)).status).toBe(409);
      const engine = app.get(ASSISTANT_ENGINE);
      const enabled = jest.spyOn(engine, "isEnabled").mockReturnValue(true);
      const reply = jest.spyOn(engine, "reply");
      try {
        expect(
          (
            await req(`/assistant/conversations/${id}/messages`, {
              content: "כן",
              clientMessageId: randomUUID(),
            })
          ).status,
        ).toBe(404);
        expect(reply).not.toHaveBeenCalled();
      } finally {
        enabled.mockRestore();
        reply.mockRestore();
      }
      const normal = await req("/assistant/conversations", {});
      expect((await send(normal.body.id, "כן", 0)).status).toBe(404);
    });
    it("retry after a later correction returns the latest preview without reapplying the old turn", async () => {
      const c = await create(),
        key = randomUUID();
      await send(c.body.id, "עונה עונת דמה 2026", 0, key);
      await send(c.body.id, "לקוח לקוח דמה", 1);
      const retried = await send(c.body.id, "עונה עונת דמה 2026", 0, key);
      expect(retried.status).toBe(201);
      expect(retried.body.preview.revision).toBe(2);
      expect(retried.body.messages).toHaveLength(5);
    });
    it("serializes competing edits, rejecting the second stale revision", async () => {
      const c = await create();
      const out = await Promise.all([
        send(c.body.id, "עונה עונת דמה 2026", 0),
        send(c.body.id, "לקוח לקוח דמה", 0),
      ]);
      expect(out.map((x) => x.status).sort()).toEqual([201, 409]);
      expect(
        (await req(`/assistant/proposals/${c.body.id}`)).body.preview.revision,
      ).toBe(1);
    });
    it("rejects foreign user/chat and injected state/id/price inputs", async () => {
      const c = await create();
      expect(
        (
          await req(
            `/assistant/proposals/${c.body.id}`,
            undefined,
            foreignCookie,
          )
        ).status,
      ).toBe(404);
      for (const extra of [
        { state: {} },
        { customerId: 1 },
        { unitPrice: 1 },
        { packId: 1 },
      ])
        expect(
          (
            await req(`/assistant/proposals/${c.body.id}/messages`, {
              content: "כן",
              clientMessageId: randomUUID(),
              expectedRevision: 0,
              ...extra,
            })
          ).status,
        ).toBe(400);
    });
    it("invalid stored metadata and catalog version fail closed", async () => {
      const c = await create();
      await ds.query(
        'UPDATE assistant_order_proposal SET "catalogVersion"=9 WHERE "conversationId"=$1',
        [c.body.id],
      );
      expect((await req(`/assistant/proposals/${c.body.id}`)).status).toBe(409);
      await ds.query(
        'UPDATE assistant_order_proposal SET "catalogVersion"=1,state=\'{}\'::jsonb WHERE "conversationId"=$1',
        [c.body.id],
      );
      expect((await send(c.body.id, "כן", 0)).status).toBe(409);
    });
    it("rolls back both messages and state on a later transaction failure", async () => {
      const c = await create();
      await ds.query(
        `CREATE FUNCTION fail_proposal_turn() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'synthetic rollback'; END; $$ LANGUAGE plpgsql`,
      );
      await ds.query(
        `CREATE TRIGGER fail_turn BEFORE INSERT ON assistant_proposal_turn FOR EACH ROW EXECUTE FUNCTION fail_proposal_turn()`,
      );
      try {
        expect((await send(c.body.id, "עונה עונת דמה 2026", 0)).status).toBe(
          500,
        );
      } finally {
        await ds.query("DROP TRIGGER fail_turn ON assistant_proposal_turn");
        await ds.query("DROP FUNCTION fail_proposal_turn()");
      }
      const r = await req(`/assistant/proposals/${c.body.id}`);
      expect(r.body.preview.revision).toBe(0);
      expect(r.body.messages).toHaveLength(1);
    });
    it("expired gate blocks new writes, keeps existing proposal readable", async () => {
      const c = await create();
      const old = process.env["ASSISTANT_PROPOSAL_UNTIL"];
      process.env["ASSISTANT_PROPOSAL_UNTIL"] = String(Date.now() - 1);
      try {
        expect((await send(c.body.id, "כן", 0)).status).toBe(503);
        expect((await req(`/assistant/proposals/${c.body.id}`)).status).toBe(
          200,
        );
      } finally {
        process.env["ASSISTANT_PROPOSAL_UNTIL"] = old;
      }
    });
    it("rechecks gate immediately before commit and rolls back", async () => {
      const c = await create();
      const service = app.get(OrderProposalService),
        spy = jest.spyOn(service, "enabled");
      let calls = 0;
      spy.mockImplementation(() => ++calls === 1);
      try {
        await expect(
          runAsUser(2, () =>
            service.send(c.body.id, {
              content: "כן",
              clientMessageId: randomUUID(),
              expectedRevision: 0,
            }),
          ),
        ).rejects.toThrow();
      } finally {
        spy.mockRestore();
      }
      expect(
        (await req(`/assistant/proposals/${c.body.id}`)).body.preview.revision,
      ).toBe(0);
    });
    it("rejects caller metadata on creation rather than accepting a state override", async () => {
      expect(
        (await req("/assistant/proposals", { state: {}, userId: 3 })).status,
      ).toBe(400);
    });
    it("rejects null state and owner/revision mismatch in durable metadata", async () => {
      const c = await create();
      const [p] = await ds.query(
        'SELECT state FROM assistant_order_proposal WHERE "conversationId"=$1',
        [c.body.id],
      );
      for (const state of [
        null,
        { ...p.state, ownerId: 3 },
        { ...p.state, revision: 4 },
      ]) {
        await ds.query(
          'UPDATE assistant_order_proposal SET state=$1 WHERE "conversationId"=$2',
          [JSON.stringify(state), c.body.id],
        );
        expect((await req(`/assistant/proposals/${c.body.id}`)).status).toBe(
          409,
        );
      }
    });
    it("fails closed for site/context/user/time-window gate mismatches", async () => {
      const service = app.get(OrderProposalService);
      for (const [key, value] of Object.entries({
        SITE_NAME: "seasonal-manager",
        ASSISTANT_PROPOSAL_DEPLOY_CONTEXT: "deploy-preview",
        ASSISTANT_PROPOSAL_ENABLED: "0",
        ASSISTANT_PROPOSAL_USER_ID: "3",
        ASSISTANT_PROPOSAL_SINCE: "NaN",
        ASSISTANT_PROPOSAL_UNTIL: String(Date.now() + 1300000),
      })) {
        const old = process.env[key];
        process.env[key] = value;
        try {
          expect(runAsUser(2, () => service.enabled())).toBe(false);
        } finally {
          process.env[key] = old;
        }
      }
    });
    it("uses explicit runtime marker, never assumes build-only CONTEXT reaches a function", () => {
      const service = app.get(OrderProposalService),
        old = process.env["CONTEXT"];
      delete process.env["CONTEXT"];
      try {
        expect(runAsUser(2, () => service.enabled())).toBe(true);
        delete process.env["ASSISTANT_PROPOSAL_DEPLOY_CONTEXT"];
        expect(runAsUser(2, () => service.enabled())).toBe(false);
      } finally {
        process.env["CONTEXT"] = old;
        process.env["ASSISTANT_PROPOSAL_DEPLOY_CONTEXT"] = "production";
      }
    });
    it("refuses a destructive schema downgrade while proposal conversations remain", async () => {
      const q = ds.createQueryRunner();
      await q.connect();
      try {
        await expect(
          new AddChatOrderProposal1763600001000().down(q),
        ).rejects.toThrow("Proposal conversations exist");
      } finally {
        await q.release();
      }
      const c = await create();
      expect((await req(`/assistant/proposals/${c.body.id}`)).status).toBe(200);
    });
    it("deleting chat cascades state and replay rows", async () => {
      const c = await create();
      await send(c.body.id, "כן", 0);
      await ds.getRepository("assistant_conversation").delete(c.body.id);
      expect(
        await ds.query(
          'SELECT 1 FROM assistant_order_proposal WHERE "conversationId"=$1',
          [c.body.id],
        ),
      ).toEqual([]);
      expect(
        await ds.query(
          'SELECT 1 FROM assistant_proposal_turn WHERE "conversationId"=$1',
          [c.body.id],
        ),
      ).toEqual([]);
    });
  },
);
