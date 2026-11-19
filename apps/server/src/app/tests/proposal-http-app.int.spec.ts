import { Test } from "@nestjs/testing";
import { INestApplication } from "@nestjs/common";
import { DataSource } from "typeorm";
import { Client } from "pg";
import { randomUUID } from "crypto";
import { UserEntity } from "../entities/entities";
import { hashPassword } from "../Auth/Helpers/Auth.helpers";
import { installManagedProposalFixture } from "../Assistant/Service/Proposal.fixture-install";
import { INTERPRET_FIXTURE_ID } from "../Assistant/Helpers/GroqProposal.transport";
import { GROQ_URL } from "../Assistant/Helpers/GroqAssistant.engine";
(process.env.DATABASE_URL ? describe : describe.skip)(
  "managed default-off transport through actual AppModule in disposable PostgreSQL",
  () => {
    it("opens chat-only window, runs mocked HTTP, deduplicates, blocks save and shuts off while preserving reads", async () => {
      const prior = { ...process.env },
        schema = "interpret_http_" + Date.now(),
        network = global.fetch;
      const env = {
        DB_SCHEMA: schema,
        AUTH_SECRET: "offline-managed-interpretation-only-12345678900",
        SITE_NAME: "seasonal-manager-dev",
        ASSISTANT_SAVE_ENV: "seasonal-manager-dev",
        ASSISTANT_SAVE_FIXTURE: INTERPRET_FIXTURE_ID,
        ASSISTANT_SAVE_ENABLED: "0",
        ASSISTANT_SAVE_SINCE: "0",
        ASSISTANT_SAVE_UNTIL: "0",
        ASSISTANT_ENGINE_ENABLED: "0",
        ASSISTANT_PROPOSAL_ENABLED: "0",
        ASSISTANT_INTERPRET_ENABLED: "0",
        ASSISTANT_INTERPRET_OWNER: "11",
        ASSISTANT_INTERPRET_FIXTURE: INTERPRET_FIXTURE_ID,
        ASSISTANT_INTERPRET_FREE_VERIFIED: "1",
        ASSISTANT_INTERPRET_ZDR_VERIFIED: "1",
        ASSISTANT_INTERPRET_SINCE: String(Date.now() - 1000),
        ASSISTANT_INTERPRET_UNTIL: String(Date.now() + 1000000),
        GROQ_API_KEY: "offline-test-key-not-a-real-credential",
      };
      Object.assign(process.env, env);
      const pg = new Client({ connectionString: process.env.DATABASE_URL });
      await pg.connect();
      await pg.query(`CREATE SCHEMA "${schema}"`);
      await pg.end();
      let app: INestApplication | undefined;
      const provider = jest.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            choices: [
              {
                finish_reason: "stop",
                message: {
                  content: JSON.stringify({
                    changes: [
                      { kind: "season", name: "עונת דמה 2026" },
                      { kind: "customer", name: "לקוח דמה" },
                      { kind: "add", product: "ענב דמה", cartons: 2 },
                    ],
                  }),
                },
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );
      const spy = jest
        .spyOn(global, "fetch")
        .mockImplementation((url, init) =>
          String(url) === GROQ_URL ? provider(url, init) : network(url, init),
        );
      try {
        const { AppModule } = await import("../app.module");
        const mod = await Test.createTestingModule({
          imports: [AppModule],
        }).compile();
        app = mod.createNestApplication();
        app.setGlobalPrefix("api");
        await app.listen(0, "127.0.0.1");
        const ds = mod.get(DataSource),
          base = (await app.getUrl()) + "/api";
        await ds.query(
          'INSERT INTO app_user (id,email,"passwordHash",role,"mustChangePassword") VALUES ($1,$2,$3,$4,$5)',
          [
            11,
            "assistant-save-qa@example.invalid",
            hashPassword("offline-fixture-only"),
            "user",
            false,
          ],
        );
        await installManagedProposalFixture(ds, {
          ownerId: 11,
          expectedEmail: "assistant-save-qa@example.invalid",
          fixtureId: INTERPRET_FIXTURE_ID,
        });
        const login = await network(base + "/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            email: "assistant-save-qa@example.invalid",
            password: "offline-fixture-only",
          }),
        });
        const cookie = login.headers.get("set-cookie")!.split(";")[0];
        expect(cookie).toContain("sid=");
        const req = async (path: string, body?: unknown) => {
          const r = await network(base + path, {
            method: body === undefined ? "GET" : "POST",
            headers: {
              cookie,
              "content-type": "application/json",
              "x-proposal-request": "1",
            },
            ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          });
          return { status: r.status, body: await r.json() };
        };
        expect((await req("/assistant/proposals", {})).status).toBe(503);
        expect(provider).not.toHaveBeenCalled();
        process.env.ASSISTANT_INTERPRET_ENABLED = "1";
        expect(
          (await req("/assistant/proposal-save/status")).body.enabled,
        ).toBe(false);
        const created = await req("/assistant/proposals", {});
        expect(created.status).toBe(201);
        const id = created.body.id;
        const message = {
          content: "תכין ללקוח דמה בעונת דמה 2026 שני קרטונים של ענב דמה",
          clientMessageId: randomUUID(),
          expectedRevision: 0,
        };
        const result = await req(
          `/assistant/proposals/${id}/messages`,
          message,
        );
        expect(result.status).toBe(201);
        expect(result.body.preview.total).toBe(180);
        expect(result.body.preview.revision).toBe(1);
        expect(provider).toHaveBeenCalledTimes(1);
        const sent = JSON.parse(provider.mock.calls[0][1].body),
          payload = JSON.parse(sent.messages[1].content);
        expect(payload.catalog.packs.map((p: any) => p.product)).toEqual([
          "ענב דמה",
          "מוצר דמה אפס",
        ]);
        expect(JSON.stringify(sent)).not.toMatch(
          /ownerId|unitPrice|availableCartons|boxIds|assistant-save-qa|packId/u,
        );
        expect(
          (await req(`/assistant/proposals/${id}/messages`, message)).body
            .preview,
        ).toEqual(result.body.preview);
        expect(provider).toHaveBeenCalledTimes(1);
        expect(
          (
            await req(`/assistant/proposal-save/${id}/review`, {
              revision: 1,
              action: "active",
            })
          ).status,
        ).not.toBe(201);
        const [counts] = await ds.query(
          "SELECT (SELECT count(*)::int FROM sale) sales,(SELECT count(*)::int FROM assistant_receipt) receipts,(SELECT count(*)::int FROM assistant_token_ledger) attempts",
        );
        expect(counts).toEqual({ sales: 0, receipts: 0, attempts: 1 });
        process.env.ASSISTANT_INTERPRET_ENABLED = "0";
        expect(
          (
            await req(`/assistant/proposals/${id}/messages`, {
              ...message,
              clientMessageId: randomUUID(),
              expectedRevision: 1,
            })
          ).status,
        ).toBe(503);
        expect(
          (await req(`/assistant/proposals/${id}`)).body.preview.total,
        ).toBe(180);
        expect(provider).toHaveBeenCalledTimes(1);
      } finally {
        spy.mockRestore();
        await app?.close();
        const pg = new Client({ connectionString: process.env.DATABASE_URL });
        await pg.connect();
        await pg.query(`DROP SCHEMA "${schema}" CASCADE`);
        await pg.end();
        process.env = prior;
      }
    }, 60000);
  },
);
