import { Test } from "@nestjs/testing";
import { INestApplication } from "@nestjs/common";
import { DataSource } from "typeorm";
import { Client } from "pg";
import { randomUUID } from "crypto";
import * as E from "../entities/entities";
import { AssistantConversationEntity } from "../Assistant/Assistant.entities";
import { newProposal } from "../Assistant/Helpers/Assistant.order-proposal";
import { hashPassword, signSession } from "../Auth/Helpers/Auth.helpers";
import { GoodsType } from "@seasonal-manager/shared-types";

/**
 * The order commit pins the committed season into the durable receipt: the
 * client refresh notification must carry the season the save actually
 * committed into, never the selection shown at notify time. Asserted on the
 * commit response, the stored receipt row, and the recovery read.
 */
(process.env.DATABASE_URL ? describe : describe.skip)(
  "proposal save receipt pins the committed season",
  () => {
    it("commit, stored receipt and recovery all carry the manifest season", async () => {
      const prior = { ...process.env };
      const schema = `receipt_season_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
      const fixtureId = randomUUID();
      Object.assign(process.env, {
        DB_SCHEMA: schema,
        AUTH_SECRET: "receipt-season-local-fixture-only-1234567890",
        SITE_NAME: "seasonal-manager-dev",
        ASSISTANT_SAVE_ENV: "seasonal-manager-dev",
        ASSISTANT_SAVE_FIXTURE: fixtureId,
        ASSISTANT_SAVE_ENABLED: "1",
        ASSISTANT_SAVE_SINCE: String(Date.now() - 1000),
        ASSISTANT_SAVE_UNTIL: String(Date.now() + 600000),
        GROQ_ENABLED: "0",
        ASSISTANT_ENABLED: "0",
      });
      const c = new Client({ connectionString: process.env["DATABASE_URL"] });
      await c.connect();
      await c.query(`CREATE SCHEMA "${schema}"`);
      await c.end();
      let app: INestApplication | undefined;
      let ds: DataSource;
      try {
        const { buildDataSourceOptions, MIGRATIONS } = await import(
          "../database/data-source"
        );
        const upgrade = new DataSource({
          ...buildDataSourceOptions(),
          migrations: MIGRATIONS.slice(0, -1),
        });
        await upgrade.initialize();
        await upgrade.destroy();
        const { AppModule } = await import("../app.module");
        const mod = await Test.createTestingModule({
          imports: [AppModule],
        }).compile();
        app = mod.createNestApplication();
        app.setGlobalPrefix("api");
        await app.listen(4277, "127.0.0.1");
        ds = mod.get(DataSource);

        const owner = await ds.getRepository(E.UserEntity).save({
          email: "receipt-season-owner@example.test",
          passwordHash: hashPassword("local-receipt-season-fixture-only"),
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
        const product = await ds.getRepository(E.ProductEntity).save({
          userId: owner.id,
          categoryId: category.id,
          supplierId: supplier.id,
          name: "ענב דמה",
          grade: "regular",
          basePrice: 9,
        });
        const goods = await ds.getRepository(E.GoodsReceiptEntity).save({
          userId: owner.id,
          seasonId: season.id,
          supplierId: supplier.id,
          type: GoodsType.Regular,
          receivedAt: 1,
        });
        const boxes = await ds.getRepository(E.BoxEntity).save(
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
            title: "קבלה",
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
          provenance: { season: "message", customer: "message", lines: "message" },
        };
        await ds.query(
          'INSERT INTO assistant_order_proposal ("conversationId","userId","draftId","catalogVersion",revision,state) VALUES($1,$2,$3,3,2,$4)',
          [conversation.id, owner.id, state.id, JSON.stringify(state)],
        );
        const catalog = {
          seasons: [{ id: season.id, ownerId: owner.id, name: season.name }],
          customers: [{ id: customer.id, ownerId: owner.id, name: customer.name }],
          packs: [
            {
              id: product.id,
              ownerId: owner.id,
              seasonId: season.id,
              productId: product.id,
              product: "ענב דמה",
              supplier: supplier.name,
              grade: "רגיל",
              unitsPerCarton: 10,
              unitPrice: 9,
              availableCartons: 3,
            },
          ],
        };
        await ds.query(
          "INSERT INTO assistant_fixture_set(id,owner,environment,version,enabled,binding,created_at) VALUES($1,$2,$3,3,true,$4,$5)",
          [
            fixtureId,
            owner.id,
            "seasonal-manager-dev",
            JSON.stringify({
              catalog,
              packs: [
                {
                  packId: product.id,
                  productId: product.id,
                  supplierId: supplier.id,
                  unitsPerCarton: 10,
                  boxIds: boxes.map((b) => b.id),
                },
              ],
            }),
            Date.now(),
          ],
        );

        const cookie = `sid=${signSession(owner.id)}`;
        const call = (path: string, body: unknown) =>
          fetch(`http://127.0.0.1:4277/api/assistant/proposal-save/${path}`, {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "x-proposal-request": "1",
              cookie,
            },
            body: JSON.stringify(body),
          }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }));

        const review = await call(`${conversation.id}/review`, { revision: 2, action: "draft" });
        expect([200, 201]).toContain(review.status);
        const proof = review.body as { confirmationId: string; fingerprint: string };

        const commit = await call(`${conversation.id}/commit`, {
          confirmationId: proof.confirmationId,
          fingerprint: proof.fingerprint,
        });
        expect([200, 201]).toContain(commit.status);
        const receipt = commit.body as { id: string; seasonId?: number };
        expect(receipt.seasonId).toBe(season.id);

        const stored = await ds.query(
          "SELECT result FROM assistant_receipt WHERE conversation=$1",
          [conversation.id],
        );
        expect(stored).toHaveLength(1);
        expect(stored[0].result.seasonId).toBe(season.id);

        const recovered = await call(`${conversation.id}/recover`, {});
        expect([200, 201]).toContain(recovered.status);
        expect((recovered.body as { receipt?: { seasonId?: number } }).receipt?.seasonId).toBe(season.id);
      } finally {
        await app?.close();
        const cleanup = new Client({ connectionString: process.env["DATABASE_URL"] });
        await cleanup.connect();
        await cleanup.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
        await cleanup.end();
        process.env = prior;
      }
    }, 120000);
  },
);
