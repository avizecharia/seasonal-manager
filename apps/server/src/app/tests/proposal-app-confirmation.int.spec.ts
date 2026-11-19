import { Test } from "@nestjs/testing";
import { INestApplication } from "@nestjs/common";
import { DataSource } from "typeorm";
import { Client } from "pg";
import { randomUUID } from "crypto";
import { spawn, ChildProcess } from "child_process";
import { writeFileSync, readFileSync, existsSync, rmSync } from "fs";
import * as E from "../entities/entities";
import { AssistantConversationEntity } from "../Assistant/Assistant.entities";
import { newProposal } from "../Assistant/Helpers/Assistant.order-proposal";
import { hashPassword } from "../Auth/Helpers/Auth.helpers";
import { GoodsType } from "@seasonal-manager/shared-types";
const run =
  process.env["APP_CONFIRMATION_BROWSER"] === "1" &&
  process.env["DATABASE_URL"];
(run ? describe : describe.skip)(
  "actual app-owned fake-only durable confirmation",
  () => {
    it("migrates, uses actual AppModule routes/launcher, restarts and preserves receipts/deletion semantics", async () => {
      const prior = { ...process.env };
      const schema = `preflight_${Date.now()}_${Math.floor(Math.random() * 1e6)}`,
        fixtureId = randomUUID();
      Object.assign(process.env, {
        DB_SCHEMA: schema,
        AUTH_SECRET: "app-owned-local-fixture-only-123456789000",
        SITE_NAME: "seasonal-manager-dev",
        ASSISTANT_SAVE_ENV: "seasonal-manager-dev",
        ASSISTANT_SAVE_FIXTURE: fixtureId,
        ASSISTANT_SAVE_ENABLED: "1",
        ASSISTANT_SAVE_SINCE: String(Date.now() - 1000),
        ASSISTANT_SAVE_UNTIL: String(Date.now() + 1100000),
        GROQ_ENABLED: "0",
        ASSISTANT_ENABLED: "0",
      });
      const c = new Client({ connectionString: process.env["DATABASE_URL"] });
      await c.connect();
      await c.query(`CREATE SCHEMA "${schema}"`);
      await c.end();
      let app: INestApplication | undefined, vite: ChildProcess | undefined;
      let ds: DataSource;
      const { buildDataSourceOptions, MIGRATIONS } =
        await import("../database/data-source");
      const upgrade = new DataSource({
        ...buildDataSourceOptions(),
        migrations: MIGRATIONS.slice(0, -1),
      });
      await upgrade.initialize();
      await upgrade.destroy();
      const { AppModule } = await import("../app.module");
      const boot = async () => {
        const mod = await Test.createTestingModule({
          imports: [AppModule],
        }).compile();
        app = mod.createNestApplication();
        app.setGlobalPrefix("api");
        await app.listen(4278, "127.0.0.1");
        ds = mod.get(DataSource);
      };
      try {
        await boot();
        const owner = await ds.getRepository(E.UserEntity).save({
          email: "recovery-owner@example.test",
          passwordHash: hashPassword("local-recovery-fixture-only"),
          role: "user",
          mustChangePassword: false,
        });
        await ds.getRepository(E.UserEntity).save({
          email: "recovery-foreign@example.test",
          passwordHash: hashPassword("local-recovery-fixture-only"),
          role: "user",
          mustChangePassword: false,
        });
        const category = await ds
          .getRepository(E.ProductCategoryEntity)
          .save({ userId: owner.id, name: "קטגוריית דמה" });
        const season = await ds.getRepository(E.SeasonEntity).save({
          userId: owner.id,
          categoryId: category.id,
          name: "עונת דמה 2026",
          year: 2026,
          startDate: 1,
          endDate: 2,
          active: true,
        });
        const customer = await ds
          .getRepository(E.CustomerEntity)
          .save({ userId: owner.id, name: "לקוח דמה" });
        const supplier = await ds
          .getRepository(E.SupplierEntity)
          .save({ userId: owner.id, name: "ספק דמה" });
        const bindings: {
            packId: number;
            productId: number;
            supplierId: number;
            unitsPerCarton: number;
            boxIds: number[];
          }[] = [],
          proposals = [];
        for (const [label, price] of [
          ["draft", 9],
          ["active", 9],
          ["zero", 0],
          ["stale", 9],
          ["expiry", 9],
        ] as const) {
          const product = await ds.getRepository(E.ProductEntity).save({
            userId: owner.id,
            categoryId: category.id,
            supplierId: supplier.id,
            name: `ענב דמה ${label}`,
            grade: "regular",
            basePrice: price,
          });
          const goods = await ds.getRepository(E.GoodsReceiptEntity).save({
            userId: owner.id,
            seasonId: season.id,
            supplierId: supplier.id,
            type: GoodsType.Regular,
            receivedAt: 1,
          });
          await ds.getRepository(E.BoxEntity).save(
            [1, 2, 3].map(() => ({
              userId: owner.id,
              seasonId: season.id,
              productId: product.id,
              goodsReceiptId: goods.id,
              itemCount: 10,
            })),
          );
          const conversation = await ds
            .getRepository(AssistantConversationEntity)
            .save({
              userId: owner.id,
              kind: "order_proposal",
              title: label,
              createdAt: 1,
              updatedAt: 1,
            });
          const state = {
            ...newProposal({
              ownerId: owner.id,
              conversationId: conversation.id,
              draftId: randomUUID(),
            }),
            revision: 2,
            seasonId: season.id,
            customerId: customer.id,
            lines: [{ packId: product.id, cartons: 2 }],
            provenance: {
              season: "message",
              customer: "message",
              lines: "message",
            },
          };
          await ds.query(
            'INSERT INTO assistant_order_proposal ("conversationId","userId","draftId","catalogVersion",revision,state) VALUES($1,$2,$3,1,2,$4)',
            [conversation.id, owner.id, state.id, JSON.stringify(state)],
          );
          bindings.push({
            packId: product.id,
            productId: product.id,
            supplierId: supplier.id,
            unitsPerCarton: 10,
            boxIds: (
              await ds
                .getRepository(E.BoxEntity)
                .findBy({ productId: product.id })
            ).map((b) => b.id),
          });
          proposals.push({ label, id: conversation.id, productId: product.id });
        }

        const catalog = {
          seasons: [{ id: season.id, ownerId: owner.id, name: season.name }],
          customers: [
            { id: customer.id, ownerId: owner.id, name: customer.name },
          ],
          packs: bindings.map((b, i) => ({
            id: b.packId,
            ownerId: owner.id,
            seasonId: season.id,
            productId: b.productId,
            product: `ענב דמה ${proposals[i].label}`,
            supplier: supplier.name,
            grade: "רגיל",
            unitsPerCarton: 10,
            unitPrice: proposals[i].label === "zero" ? 0 : 9,
            availableCartons: 3,
          })),
        };
        await ds.query(
          "INSERT INTO assistant_fixture_set(id,owner,environment,version,enabled,binding,created_at) VALUES($1,$2,$3,3,true,$4,$5)",
          [
            fixtureId,
            owner.id,
            "seasonal-manager-dev",
            JSON.stringify({ catalog, packs: bindings }),
            Date.now(),
          ],
        );
        writeFileSync(
          "/downloads/recovery-browser-fixture.json",
          JSON.stringify({ proposals, schema }),
        );
        vite = spawn(
          process.execPath,
          [
            "node_modules/vite/bin/vite.js",
            "--config",
            "apps/client/tests/commit-local/vite.config.mts",
            "--host",
            "127.0.0.1",
            "--port",
            "4279",
          ],
          {
            stdio: "inherit",
            env: { ...process.env, LOCAL_RECOVERY_BROWSER: "1" },
          },
        );
        for (let i = 0; i < 100; i++) {
          try {
            if (
              (
                await fetch(
                  "http://127.0.0.1:4279/tests/commit-local/index.html",
                )
              ).ok
            )
              break;
          } catch {
            /* starting */
          }
          await new Promise((r) => setTimeout(r, 100));
        }
        rmSync("/tmp/recovery-control.json", { force: true });
        rmSync("/tmp/recovery-control-done", { force: true });
        const control = setInterval(async () => {
          if (!existsSync("/tmp/recovery-control.json")) return;
          const request = JSON.parse(
            readFileSync("/tmp/recovery-control.json", "utf8"),
          );
          rmSync("/tmp/recovery-control.json");
          try {
            if (request.kind === "price")
              await ds
                .getRepository(E.ProductEntity)
                .update(bindings[3].productId, { basePrice: 10 });
            if (request.kind === "expiry")
              await ds.query(
                "UPDATE assistant_confirmation SET expires=0 WHERE conversation=$1",
                [request.conversationId],
              );
            writeFileSync("/tmp/recovery-control-done", "done");
          } catch (e) {
            writeFileSync("/tmp/recovery-control-done", String(e));
          }
        }, 30);
        try {
          const browser = spawn(
            "python",
            ["apps/server/src/app/tests/browser/commit-app-browser.py"],
            { stdio: "inherit" },
          );
          expect(await new Promise((r) => browser.on("exit", r))).toBe(0);
        } finally {
          clearInterval(control);
        }
        const before = await ds.query(
          "SELECT * FROM assistant_receipt ORDER BY conversation",
        );
        expect(before).toHaveLength(3);
        await app?.close();
        await boot();
        const login = await fetch("http://127.0.0.1:4278/api/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            email: owner.email,
            password: "local-recovery-fixture-only",
          }),
        });
        const cookie = login.headers.get("set-cookie")?.split(";")[0] ?? "";
        const call = async (
          path: string,
          body?: unknown,
          method = body === undefined ? "GET" : "POST",
          headers: Record<string, string> = {},
        ) =>
          fetch("http://127.0.0.1:4278/api/" + path, {
            method,
            headers: {
              cookie,
              "content-type": "application/json",
              "x-proposal-request": "1",
              ...headers,
            },
            ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          });
        const first = before[0];
        expect(
          (
            await call(
              `assistant/proposal-save/${first.conversation}/recover`,
              {},
            )
          ).status,
        ).toBe(201);
        expect(
          (
            await (
              await call(
                `assistant/proposal-save/${first.conversation}/recover`,
                {},
              )
            ).json()
          ).receipt,
        ).toEqual(first.result);
        expect(
          (
            await call(`assistant/proposal-save/${first.conversation}/commit`, {
              confirmationId: first.confirmation,
              fingerprint: first.fingerprint,
            })
          ).status,
        ).toBe(201);
        const make = async () => {
          const created = await (await call("assistant/proposals", {})).json();
          let revision = 0;
          for (const content of [
            "עונה עונת דמה 2026",
            "לקוח לקוח דמה",
            "הוסף 1 קרטונים של ענב דמה expiry",
          ]) {
            const turn = await (
              await call(`assistant/proposals/${created.id}/messages`, {
                content,
                clientMessageId: randomUUID(),
                expectedRevision: revision,
              })
            ).json();
            revision = turn.preview.revision;
          }
          const proof = await (
            await call(`assistant/proposal-save/${created.id}/review`, {
              revision,
              action: "draft",
            })
          ).json();
          expect(proof.confirmationId).toBeTruthy();
          return { conversation: created.id, proof };
        };
        const doomed = await make();
        expect(
          (
            await call(
              `assistant/conversations/${doomed.conversation}`,
              undefined,
              "DELETE",
            )
          ).status,
        ).toBe(204);
        expect(
          (
            await call(
              `assistant/proposal-save/${doomed.conversation}/commit`,
              {
                confirmationId: doomed.proof.confirmationId,
                fingerprint: doomed.proof.fingerprint,
              },
            )
          ).status,
        ).toBe(404);
        // Gate expires during a real DB wait. Shared writer and receipt must roll back together.
        const pending = await make();
        const held = ds.createQueryRunner();
        await held.connect();
        await held.startTransaction();
        try {
          await held.query(
            'SELECT id FROM box WHERE "productId"=$1 FOR UPDATE',
            [bindings[4].productId],
          );
          const saving = call(
            `assistant/proposal-save/${pending.conversation}/commit`,
            {
              confirmationId: pending.proof.confirmationId,
              fingerprint: pending.proof.fingerprint,
            },
          );
          let waiting = false;
          for (let i = 0; i < 100; i++) {
            const [w] = await ds.query(
              `SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type='Lock' AND query ILIKE '%box%'`,
            );
            if (w.n > 0) {
              waiting = true;
              break;
            }
            await new Promise((r) => setTimeout(r, 20));
          }
          expect(waiting).toBe(true);
          process.env["ASSISTANT_SAVE_UNTIL"] = String(Date.now() - 1);
          await held.commitTransaction();
          expect((await saving).status).toBe(503);
          expect(
            (
              await ds.query(
                "SELECT id FROM assistant_receipt WHERE conversation=$1",
                [pending.conversation],
              )
            ).length,
          ).toBe(0);
          expect((await ds.query("SELECT id FROM sale")).length).toBe(6);
        } finally {
          if (held.isTransactionActive) await held.rollbackTransaction();
          await held.release();
          process.env["ASSISTANT_SAVE_UNTIL"] = String(Date.now() + 1100000);
        }
        // Registry disable and unmanaged business rows reject new review without hiding receipts.
        await ds.query(
          "UPDATE assistant_fixture_set SET enabled=false WHERE id=$1",
          [fixtureId],
        );
        expect(
          (
            await call(
              `assistant/proposal-save/${pending.conversation}/review`,
              { revision: 3, action: "draft" },
            )
          ).status,
        ).toBe(503);
        await ds.query(
          "UPDATE assistant_fixture_set SET enabled=true WHERE id=$1",
          [fixtureId],
        );
        const extra = await ds
          .getRepository(E.CustomerEntity)
          .save({ userId: owner.id, name: "unmanaged local test row" });
        expect(
          (
            await call(
              `assistant/proposal-save/${pending.conversation}/review`,
              { revision: 3, action: "draft" },
            )
          ).status,
        ).toBe(503);
        await ds.getRepository(E.CustomerEntity).delete(extra.id);
        const { AddProposalConfirmation1763600002000 } =
          await import("../database/1763600002000-AddProposalConfirmation");
        const rollback = ds.createQueryRunner();
        await rollback.connect();
        try {
          await expect(
            new AddProposalConfirmation1763600002000().down(rollback),
          ).rejects.toThrow("Durable receipts exist");
        } finally {
          await rollback.release();
        }
        const originalTarget = await (
          await call(
            `assistant/proposal-save/${first.conversation}/saved-order`,
          )
        ).json();
        const edit = await (
          await call(`sales/${originalTarget.saleId}/edit`)
        ).json();
        expect(
          (
            await call(
              `sales/${originalTarget.saleId}`,
              {
                ...edit.input,
                lines: [{ boxId: edit.input.lines[0].boxId, overridePrice: 7 }],
              },
              "PATCH",
            )
          ).status,
        ).toBe(200);
        const editedTarget = await (
          await call(
            `assistant/proposal-save/${first.conversation}/saved-order`,
          )
        ).json();
        expect(editedTarget.receipt).toEqual(first.result);
        expect(editedTarget.state).toBe("editable");
        const active = before[1],
          activeTarget = await (
            await call(
              `assistant/proposal-save/${active.conversation}/saved-order`,
            )
          ).json();
        expect(
          (
            await call(
              `sales/${activeTarget.saleId}/group`,
              undefined,
              "DELETE",
            )
          ).status,
        ).toBe(204);
        expect(
          await (
            await call(
              `assistant/proposal-save/${active.conversation}/saved-order`,
            )
          ).json(),
        ).toMatchObject({ state: "cancelled", receipt: active.result });
        const race = await make(),
          heldRace = ds.createQueryRunner();
        await heldRace.connect();
        await heldRace.startTransaction();
        try {
          await heldRace.query(
            'SELECT id FROM box WHERE "productId"=$1 FOR UPDATE',
            [bindings[4].productId],
          );
          const commitRace = call(
            `assistant/proposal-save/${race.conversation}/commit`,
            {
              confirmationId: race.proof.confirmationId,
              fingerprint: race.proof.fingerprint,
            },
          );
          for (let i = 0; i < 100; i++) {
            const [w] = await ds.query(
              `SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type='Lock' AND query ILIKE '%box%'`,
            );
            if (w.n > 0) break;
            await new Promise((r) => setTimeout(r, 20));
          }
          const deleteRace = call(
            `assistant/conversations/${race.conversation}`,
            undefined,
            "DELETE",
          );
          let blocked = false;
          for (let i = 0; i < 100; i++) {
            const [w] = await ds.query(
              `SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type='Lock' AND query ILIKE '%pg_advisory_xact_lock%'`,
            );
            if (w.n > 0) {
              blocked = true;
              break;
            }
            await new Promise((r) => setTimeout(r, 20));
          }
          expect(blocked).toBe(true);
          await heldRace.commitTransaction();
          expect((await commitRace).status).toBe(201);
          expect((await deleteRace).status).toBe(204);
          const [persisted] = await ds.query(
            "SELECT * FROM assistant_receipt WHERE conversation=$1",
            [race.conversation],
          );
          expect(persisted).toBeDefined();
          before.push(persisted);
          expect(
            (
              await (
                await call(
                  `assistant/proposal-save/${race.conversation}/recover`,
                  {},
                )
              ).json()
            ).receipt,
          ).toEqual(persisted.result);
        } finally {
          if (heldRace.isTransactionActive)
            await heldRace.rollbackTransaction();
          await heldRace.release();
        }
        const { installManagedProposalFixture } =
          await import("../Assistant/Service/Proposal.fixture-install");
        process.env["ASSISTANT_SAVE_ENABLED"] = "0";
        const fresh = await ds.getRepository(E.UserEntity).save({
            email: "empty-managed-tenant@example.test",
            passwordHash: hashPassword("local-only"),
            role: "user",
            mustChangePassword: false,
          }),
          freshFixture = randomUUID();
        expect(
          (
            await installManagedProposalFixture(ds, {
              ownerId: fresh.id,
              expectedEmail: fresh.email,
              fixtureId: freshFixture,
            })
          ).created,
        ).toBe(true);
        expect(
          (
            await installManagedProposalFixture(ds, {
              ownerId: fresh.id,
              expectedEmail: fresh.email,
              fixtureId: freshFixture,
            })
          ).created,
        ).toBe(false);
        await expect(
          installManagedProposalFixture(ds, {
            ownerId: owner.id,
            expectedEmail: owner.email,
            fixtureId: randomUUID(),
          }),
        ).rejects.toThrow("fixture_identity_conflict");
        // Gate OFF still recovers exact historical result, never issues a fresh proof.
        process.env["ASSISTANT_SAVE_ENABLED"] = "0";
        expect(
          (
            await call(`assistant/proposal-save/${first.conversation}/review`, {
              revision: 3,
              action: "draft",
            })
          ).status,
        ).toBe(503);
        expect(
          (
            await (
              await call(
                `assistant/proposal-save/${first.conversation}/recover`,
                {},
              )
            ).json()
          ).receipt,
        ).toEqual(first.result);
        expect(
          await (
            await call(`assistant/proposal-save/${first.conversation}/commit`, {
              confirmationId: first.confirmation,
              fingerprint: first.fingerprint,
            })
          ).json(),
        ).toEqual(first.result);
        // Deleting saved chat keeps receipt and business order. Exact retry survives missing chat.
        expect(
          (
            await call(
              `assistant/conversations/${first.conversation}`,
              undefined,
              "DELETE",
            )
          ).status,
        ).toBe(204);
        expect(
          (
            await (
              await call(
                `assistant/proposal-save/${first.conversation}/recover`,
                {},
              )
            ).json()
          ).receipt,
        ).toEqual(first.result);
        expect(
          (
            await ds.query('SELECT id FROM sale WHERE "transactionId"=$1', [
              first.id,
            ])
          ).length,
        ).toBe(1);
        // Cross-origin and missing custom header fail before saving.
        expect(
          (
            await call(
              `assistant/proposal-save/${first.conversation}/recover`,
              {},
              "POST",
              { "x-proposal-request": "" },
            )
          ).status,
        ).toBe(403);
        expect(
          (
            await call(
              `assistant/proposal-save/${first.conversation}/recover`,
              {},
              "POST",
              { origin: "https://other.invalid" },
            )
          ).status,
        ).toBe(403);
        expect(
          (
            await call(
              `assistant/proposal-save/${first.conversation}/recover`,
              { extra: true },
            )
          ).status,
        ).toBe(400);
        expect(
          await ds.query(
            "SELECT * FROM assistant_receipt ORDER BY conversation",
          ),
        ).toEqual(before);
        // Start the compiled application in a separate OS process against the same
        // migrated database. No fixture reinstallation or receipt copying occurs.
        await app?.close();
        app = undefined;
        const build = spawn(
          "npx",
          ["nx", "build", "server", "--skip-nx-cache"],
          { stdio: "inherit" },
        );
        expect(await new Promise((r) => build.on("exit", r))).toBe(0);
        const restarted = spawn(
          process.execPath,
          ["dist/apps/server/main.js"],
          { stdio: "inherit", env: { ...process.env, PORT: "4278" } },
        );
        try {
          let ready = false;
          for (let i = 0; i < 150; i++) {
            try {
              if ((await call("assistant/proposal-save/status")).ok) {
                ready = true;
                break;
              }
            } catch {
              /* process boot */
            }
            await new Promise((r) => setTimeout(r, 100));
          }
          expect(ready).toBe(true);
          expect(
            (
              await (
                await call(
                  `assistant/proposal-save/${first.conversation}/recover`,
                  {},
                )
              ).json()
            ).receipt,
          ).toEqual(first.result);
          expect(
            await (
              await call(
                `assistant/proposal-save/${first.conversation}/commit`,
                {
                  confirmationId: first.confirmation,
                  fingerprint: first.fingerprint,
                },
              )
            ).json(),
          ).toEqual(first.result);
          expect(
            await (await call("assistant/proposal-save/status")).json(),
          ).toMatchObject({ available: true, enabled: false });
          const checkBrowser = spawn(
            "python",
            ["apps/server/src/app/tests/browser/app-after-restart-browser.py"],
            { stdio: "inherit" },
          );
          expect(await new Promise((r) => checkBrowser.on("exit", r))).toBe(0);
        } finally {
          restarted.kill("SIGTERM");
          await new Promise((r) => restarted.on("exit", r));
        }
        writeFileSync(
          "/downloads/app-confirmation-persistence-evidence.json",
          JSON.stringify(
            {
              receipts: before.map((r) => r.result),
              upgradePreviousSchema: true,
              actualNewServerProcessSameResult: true,
              ordinaryEditorUpdateRetargets: true,
              cancellationReported: true,
              concurrentCommitDeleteSerialized: true,
              fixtureInstallIdempotent: true,
              gateOffBrowserReceiptEditor: true,
              restartSameResult: true,
              deleteBeforeCommitRejected: true,
              inflightGateExpiryRolledBack: true,
              registryDisableRefused: true,
              unmanagedTenantRowRefused: true,
              rollbackWithReceiptsRefused: true,
              gateOffRecovery: true,
              gateOffNewReview: 503,
              deletedChatReceiptSurvives: true,
              salesAfterChatDelete: 1,
              csrfMissingHeader: 403,
              csrfForeignOrigin: 403,
              unknownFields: 400,
            },
            null,
            2,
          ),
        );
      } finally {
        if (vite) {
          vite.kill("SIGTERM");
          await new Promise((r) => vite?.on("exit", r));
        }
        await app?.close();
        const cleanup = new Client({ connectionString: prior["DATABASE_URL"] });
        await cleanup.connect();
        await cleanup.query(`DROP SCHEMA "${schema}" CASCADE`);
        await cleanup.end();
        process.env = prior;
      }
    }, 120000);
  },
);
