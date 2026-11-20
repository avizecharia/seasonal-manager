import type { Request, Response, NextFunction } from "express";
import { Test } from "@nestjs/testing";
import {
  INestApplication,
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  ConflictException,
  NotFoundException,
} from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { DataSource } from "typeorm";
import { Client } from "pg";
import { spawn, ChildProcess } from "child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "fs";
import { randomUUID } from "crypto";
import {
  OrderStatus,
  SaleMode,
  GoodsType,
} from "@seasonal-manager/shared-types";
import { buildDataSourceOptions } from "../database/data-source";
import * as E from "../entities/entities";
import { AssistantConversationEntity } from "../Assistant/Assistant.entities";
import { newProposal } from "../Assistant/Helpers/Assistant.order-proposal";
import { AuthController } from "../Auth/Control/Auth.controll";
import { AuthService } from "../Auth/Service/Auth.servise";
import { AuthDal } from "../Auth/Dal/Auth.dal";
import { AuthMiddleware } from "../Auth/Helpers/Auth.middleware";
import { hashPassword } from "../Auth/Helpers/Auth.helpers";
import { currentUserId } from "../Shared/Tenant/Tenant.helpers";
import { SaleService } from "../Transactions/Sale/Service/Sale.servise";
import { SaleDal } from "../Transactions/Sale/Dal/Sale.dal";
import { InventoryService } from "../Inventory/Service/Inventory.servise";
import { AssistantLowStockDal } from "../Assistant/Dal/AssistantLowStock.dal";
import { InventoryDal } from "../Inventory/Dal/Inventory.dal";
import {
  LocalSyntheticPreflight,
  PreflightManifest,
} from "./support/local-synthetic-preflight";
import { LocalSyntheticCommit } from "./support/local-synthetic-commit";

import { OrderProposalController } from "../Assistant/Control/OrderProposal.controller";
import {
  OrderProposalService,
  LOCAL_PROPOSAL_CATALOG,
  LocalProposalCatalogSource,
} from "../Assistant/Service/OrderProposal.service";
import type { ProposalCatalog } from "../Assistant/Helpers/Assistant.order-proposal";
import { EntityManager } from "typeorm";
let localCatalog: ProposalCatalog;
let localOwner = 0;
const source: LocalProposalCatalogSource = {
  version: 2,
  assertDisposable(db) {
    const opts = (db.options as { extra?: { options?: string } }).extra
      ?.options;
    if (
      process.env["NODE_ENV"] !== "test" ||
      !/^-c search_path=preflight_[0-9]+_[0-9]+$/.test(opts ?? "")
    )
      throw Error("disposable_only");
  },
  enabled: (owner) => owner === localOwner,
  catalog(owner) {
    if (owner !== localOwner) throw Error("foreign_catalog");
    return localCatalog;
  },
  async assertMutable(m: EntityManager, owner, conversation) {
    const r = await m.query(
      "SELECT id FROM local_test_receipt WHERE owner=$1 AND conversation=$2",
      [owner, conversation],
    );
    if (r.length) throw new ConflictException("saved_proposal");
  },
};

let ds: DataSource,
  contract: LocalSyntheticCommit,
  preflight: LocalSyntheticPreflight;
const local =
  process.env["LOCAL_RECOVERY_BROWSER"] === "1" && process.env["DATABASE_URL"];
function view(m: PreflightManifest, id: string, expires: number) {
  return {
    confirmationId: id,
    fingerprint: m.fingerprint,
    revision: m.revision,
    expiresAt: expires,
    action: m.choice.status,
    season: m.season.name,
    customer: m.customer.name,
    lines: m.lines,
    total: m.total,
  };
}
function receipt(r: { id: string; status: string; total: number }) {
  return { id: r.id, action: r.status, total: r.total };
}
async function owned(id: number) {
  const c = await ds
    .getRepository(AssistantConversationEntity)
    .findOneBy({ id, userId: currentUserId(), kind: "order_proposal" });
  if (!c) throw new NotFoundException();
  return c;
}
@Controller()
class LocalController {
  @Get("assistant/status") status() {
    return { enabled: false };
  }
  @Get("assistant/conversations") async list() {
    return ds
      .getRepository(AssistantConversationEntity)
      .find({ where: { userId: currentUserId() }, order: { id: "DESC" } });
  }
  private async serialized<T>(raw: string, work: () => Promise<T>): Promise<T> {
    const id = Number(raw);
    await owned(id);
    const runner = ds.createQueryRunner();
    await runner.connect();
    try {
      await runner.query("SELECT pg_advisory_lock($1,$2)", [
        currentUserId(),
        id,
      ]);
      return await work();
    } finally {
      await runner.query("SELECT pg_advisory_unlock($1,$2)", [
        currentUserId(),
        id,
      ]);
      await runner.release();
    }
  }
  @Post("local-review/:id/recover") recover(@Param("id") raw: string) {
    return this.serialized(raw, () => this.recoverOwned(raw));
  }
  @Post("local-review/:id/review") review(
    @Param("id") raw: string,
    @Body()
    body: { action: OrderStatus.Active | OrderStatus.Draft; revision: number },
  ) {
    return this.serialized(raw, () => this.reviewOwned(raw, body));
  }
  @Post("local-review/:id/commit") commit(
    @Param("id") raw: string,
    @Body() body: { confirmationId: string; fingerprint: string },
  ) {
    return this.serialized(raw, () => this.commitOwned(raw, body));
  }

  private async recoverOwned(raw: string) {
    const id = Number(raw);
    await owned(id);
    // Serialize recovery against every in-flight confirmation. If no commit won,
    // invalidate old proofs before allowing any fresh review, never guess outcome.
    return ds.transaction(async (m) => {
      await m.query(
        `SELECT id FROM local_test_confirmation WHERE owner=$1 AND (manifest->>'conversationId')::int=$2 ORDER BY id FOR UPDATE`,
        [currentUserId(), id],
      );
      const [saved] = await m.query(
        "SELECT receipt FROM local_test_receipt WHERE owner=$1 AND conversation=$2",
        [currentUserId(), id],
      );
      if (saved) return { receipt: receipt(saved.receipt) };
      await m.query(
        `UPDATE local_test_confirmation SET expires=0 WHERE owner=$1 AND (manifest->>'conversationId')::int=$2 AND receipt IS NULL`,
        [currentUserId(), id],
      );
      return {};
    });
  }
  private async reviewOwned(
    raw: string,
    body: { action: OrderStatus.Active | OrderStatus.Draft; revision: number },
  ) {
    const id = Number(raw);
    await owned(id);
    try {
      if (!["draft", "active"].includes(body.action)) throw Error();
      const existing = await contract.recover(id);
      if (existing.receipt) throw Error();
      const manifest = await preflight.inspect(id, body.revision, {
        mode: SaleMode.PreOrder,
        status: body.action,
      });
      const proof = await contract.issue(manifest);
      const found = await contract.recover(id);
      if (!found.pending) throw Error();
      return view(manifest, proof.id, found.pending.expires);
    } catch {
      throw new ConflictException();
    }
  }
  private async commitOwned(
    raw: string,
    body: { confirmationId: string; fingerprint: string },
  ) {
    const id = Number(raw);
    await owned(id);
    try {
      const [c] = await ds.query(
        "SELECT id FROM local_test_confirmation WHERE id=$1 AND owner=$2 AND (manifest->>'conversationId')::int=$3",
        [body.confirmationId, currentUserId(), id],
      );
      if (!c) throw Error();
      return receipt(
        await contract.commit(body.confirmationId, body.fingerprint),
      );
    } catch {
      throw new ConflictException();
    }
  }
  @Get("local-review/:id/saved") async saved(@Param("id") raw: string) {
    const id = Number(raw);
    await owned(id);
    const r = await contract.recover(id);
    if (!r.receipt) throw new NotFoundException();
    const sale = await ds
      .getRepository(E.SaleEntity)
      .findOneByOrFail({ id: r.receipt.saleIds[0], userId: currentUserId() });
    const season = await ds
      .getRepository(E.SeasonEntity)
      .findOneByOrFail({ id: sale.seasonId, userId: currentUserId() });
    return { saleId: sale.id, season };
  }
  @Get("sales/:id/edit") edit(@Param("id") id: string) {
    return new SaleService(
      new SaleDal(ds, ds.getRepository(E.SaleEntity)),
    ).editData(Number(id));
  }
  @Get("customers") customers() {
    return ds
      .getRepository(E.CustomerEntity)
      .findBy({ userId: currentUserId() });
  }
  @Get("seasons") seasons() {
    return ds.getRepository(E.SeasonEntity).findBy({ userId: currentUserId() });
  }
  @Get("inventory") inventory(@Query("seasonId") id: string) {
    return new InventoryService(
      new InventoryDal(
        ds.getRepository(E.BoxEntity),
        ds.getRepository(E.SaleEntity),
        ds.getRepository(E.PurchaseLineEntity),
      ),
      new AssistantLowStockDal(
        ds.getRepository(E.BoxEntity),
        ds.getRepository(E.SeasonEntity),
      ),
    ).list(Number(id));
  }
}
(local ? describe : describe.skip)(
  "loopback authenticated durable confirmation browser proof",
  () => {
    it("lost successful response, reload recovery and actual order editor", async () => {
      const schema = `preflight_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
      process.env["AUTH_SECRET"] = "local-recovery-test-only-123456789000";
      const c = new Client({ connectionString: process.env["DATABASE_URL"] });
      await c.connect();
      await c.query(`CREATE SCHEMA "${schema}"`);
      await c.end();
      let app: INestApplication | undefined, vite: ChildProcess | undefined;
      try {
        const mod = await Test.createTestingModule({
          imports: [
            TypeOrmModule.forRoot(
              buildDataSourceOptions({ ...process.env, DB_SCHEMA: schema }),
            ),
            TypeOrmModule.forFeature(E.ALL_ENTITIES),
          ],
          controllers: [
            AuthController,
            LocalController,
            OrderProposalController,
          ],
          providers: [
            AuthService,
            AuthDal,
            OrderProposalService,
            { provide: LOCAL_PROPOSAL_CATALOG, useValue: source },
          ],
        }).compile();
        app = mod.createNestApplication();
        ds = mod.get(DataSource);
        await LocalSyntheticCommit.install(ds);
        if (process.env["NODE_ENV"] !== "test") throw Error("test_only");
        app.setGlobalPrefix("api");
        const auth = new AuthMiddleware(ds);
        app.use("/api", (req: Request, res: Response, next: NextFunction) =>
          auth.use(req, res, next),
        );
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
        const bindings = [],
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
          });
          proposals.push({ label, id: conversation.id, productId: product.id });
        }
        localOwner = owner.id;
        localCatalog = {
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
        preflight = new LocalSyntheticPreflight(ds, bindings, 2);
        contract = new LocalSyntheticCommit(ds, preflight);
        await app.listen(4278, "127.0.0.1");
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
            cwd: process.cwd(),
            stdio: "inherit",
            env: {
              ...process.env,
              LOCAL_REVIEW_PROXY: "http://127.0.0.1:4278",
            },
          },
        );
        // Dedicated local config is supplied below through a test-only environment variable.
        for (let n = 0; n < 100; n++) {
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
            /* Server may still be starting. */
          }
          await new Promise((r) => setTimeout(r, 100));
        }
        writeFileSync(
          "/downloads/recovery-browser-fixture.json",
          JSON.stringify({ proposals, schema }),
        );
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
                .update(
                  proposals.filter((p) => p.label === "stale")[0].productId,
                  {
                    basePrice: 10,
                  },
                );
            if (request.kind === "expiry")
              await ds.query(
                `UPDATE local_test_confirmation SET expires=0 WHERE (manifest->>'conversationId')::int=$1`,
                [request.conversationId],
              );
            writeFileSync("/tmp/recovery-control-done", "done");
          } catch (e) {
            writeFileSync("/tmp/recovery-control-done", String(e));
          }
        }, 30);
        const child = spawn(
          "python",
          ["apps/server/src/app/tests/browser/commit-conversation-browser.py"],
          { stdio: "inherit" },
        );
        const code = await new Promise((resolve) => child.on("exit", resolve));
        clearInterval(control);
        expect(code).toBe(0);
        // Real concurrent HTTP calls: commit waits on a held box row; recovery must
        // wait behind its owner/conversation advisory lock, then return same receipt.
        const login = await fetch("http://127.0.0.1:4278/api/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            email: "recovery-owner@example.test",
            password: "local-recovery-fixture-only",
          }),
        });
        const cookie = login.headers.get("set-cookie")?.split(";")[0];
        expect(cookie).toBeTruthy();
        const request = async (path: string, body?: unknown) => {
          const response = await fetch("http://127.0.0.1:4278/api/" + path, {
            method: body === undefined ? "GET" : "POST",
            headers: {
              cookie: cookie ?? "",
              "content-type": "application/json",
            },
            ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          });
          if (!response.ok) throw Error("unexpected_http_" + response.status);
          return response.json();
        };
        const racing = await request("assistant/proposals", {});
        let racingRevision = 0;
        for (const content of [
          "עונה עונת דמה 2026",
          "לקוח לקוח דמה",
          "הוסף 1 קרטונים של ענב דמה expiry",
        ]) {
          const state = await request(
            `assistant/proposals/${racing.id}/messages`,
            {
              content,
              clientMessageId: randomUUID(),
              expectedRevision: racingRevision,
            },
          );
          racingRevision = state.preview.revision;
        }
        const [racingProof, racingRecovery] = await Promise.all([
          request(`local-review/${racing.id}/review`, {
            action: "draft",
            revision: racingRevision,
          }),
          request(`local-review/${racing.id}/recover`, {}),
        ]);
        expect(racingRecovery.receipt).toBeUndefined();
        await request(`local-review/${racing.id}/recover`, {});
        const invalidated = await fetch(
          `http://127.0.0.1:4278/api/local-review/${racing.id}/commit`,
          {
            method: "POST",
            headers: {
              cookie: cookie ?? "",
              "content-type": "application/json",
            },
            body: JSON.stringify({
              confirmationId: racingProof.confirmationId,
              fingerprint: racingProof.fingerprint,
            }),
          },
        );
        expect(invalidated.status).toBe(409);
        const created = await request("assistant/proposals", {});
        let revision = 0;
        for (const content of [
          "עונה עונת דמה 2026",
          "לקוח לקוח דמה",
          "הוסף 2 קרטונים של ענב דמה expiry",
        ]) {
          const s = await request(
            `assistant/proposals/${created.id}/messages`,
            {
              content,
              clientMessageId: randomUUID(),
              expectedRevision: revision,
            },
          );
          revision = s.preview.revision;
        }
        const proof = await request(`local-review/${created.id}/review`, {
          action: "draft",
          revision,
        });
        const held = ds.createQueryRunner();
        await held.connect();
        await held.startTransaction();
        let released = false;
        try {
          await held.query(
            'SELECT id FROM box WHERE "productId"=$1 ORDER BY id FOR UPDATE',
            [bindings[4].productId],
          );
          let finished = false;
          const committing = request(`local-review/${created.id}/commit`, {
            confirmationId: proof.confirmationId,
            fingerprint: proof.fingerprint,
          }).then((r) => {
            finished = true;
            return r;
          });
          const waitFor = async (text: string) => {
            for (let n = 0; n < 100; n++) {
              const [r] = await ds.query(
                `SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type='Lock' AND query ILIKE $1`,
                ["%" + text + "%"],
              );
              if (r.n > 0) return;
              await new Promise((r) => setTimeout(r, 20));
            }
            throw Error("expected_lock_wait_" + text);
          };
          await waitFor("box");
          expect(finished).toBe(false);
          let recovered = false;
          const recovering = request(
            `local-review/${created.id}/recover`,
            {},
          ).then((r) => {
            recovered = true;
            return r;
          });
          await waitFor("pg_advisory_lock");
          expect(recovered).toBe(false);
          await held.commitTransaction();
          released = true;
          const [committed, recovery] = await Promise.all([
            committing,
            recovering,
          ]);
          expect(recovery.receipt).toEqual(committed);
          const outcomes = await Promise.all([
            request(`local-review/${created.id}/recover`, {}),
            request(`local-review/${created.id}/commit`, {
              confirmationId: proof.confirmationId,
              fingerprint: proof.fingerprint,
            }),
          ]);
          expect(outcomes[0].receipt).toEqual(outcomes[1]);
          const msg = await fetch(
            `http://127.0.0.1:4278/api/assistant/proposals/${created.id}/messages`,
            {
              method: "POST",
              headers: {
                cookie: cookie ?? "",
                "content-type": "application/json",
              },
              body: JSON.stringify({
                content: "תודה",
                clientMessageId: randomUUID(),
                expectedRevision: revision,
              }),
            },
          );
          expect(msg.status).toBe(409);
          writeFileSync(
            "/downloads/conversation-serialization-evidence.json",
            JSON.stringify(
              {
                conversationId: created.id,
                commitBlockedOnBox: true,
                recoveryBlockedOnConversation: true,
                receipt: committed,
                exactRetry: outcomes[1],
                savedConversationEdits: msg.status,
                concurrentReviewRecoveryInvalidation: invalidated.status,
              },
              null,
              2,
            ),
          );
        } finally {
          if (!released) await held.rollbackTransaction();
          await held.release();
        }
        const rows = await ds.query(
          "SELECT owner,conversation,draft,receipt FROM local_test_receipt ORDER BY conversation",
        );
        const sales = await ds
          .getRepository(E.SaleEntity)
          .find({ order: { id: "ASC" } });
        const signedBox = await ds
          .getRepository(E.BoxEntity)
          .findOneByOrFail({ productId: bindings[0].productId });
        await expect(
          ds.getRepository(E.SaleEntity).save({
            userId: owner.id,
            seasonId: season.id,
            customerId: customer.id,
            boxId: signedBox.id,
            mode: SaleMode.PreOrder,
            status: OrderStatus.Draft,
            quantity: 10,
            overridePrice: -2.5,
            createdAt: 1,
          }),
        ).rejects.toThrow("sale_overridePrice_check");
        expect(rows).toHaveLength(4);
        expect(sales).toHaveLength(8);
        expect(new Set(sales.map((s) => s.transactionId)).size).toBe(4);
        expect(sales.filter((s) => s.overridePrice === 0)).toHaveLength(2);
        writeFileSync(
          "/downloads/recovery-database-evidence.json",
          JSON.stringify(
            {
              receipts: rows,
              sales: sales.map((s) => ({
                id: s.id,
                boxId: s.boxId,
                transactionId: s.transactionId,
                status: s.status,
                quantity: s.quantity,
                unitPrice: s.overridePrice,
              })),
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
        const cleanup = new Client({
          connectionString: process.env["DATABASE_URL"],
        });
        await cleanup.connect();
        await cleanup.query(`DROP SCHEMA "${schema}" CASCADE`);
        await cleanup.end();
      }
    }, 120000);
  },
);
