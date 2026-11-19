import { DataSource } from "typeorm";
import { Client } from "pg";
import { randomUUID } from "crypto";
import {
  ChatOrderProposal,
  GoodsType,
  PurchaseStatus,
  OrderStatus,
  SaleMode,
} from "@seasonal-manager/shared-types";
import { buildDataSourceOptions } from "../database/data-source";
import {
  BoxEntity,
  CustomerEntity,
  GoodsReceiptEntity,
  ProductCategoryEntity,
  ProductEntity,
  PaymentEntity,
  PurchaseEntity,
  PurchaseLineEntity,
  SaleEntity,
  SeasonEntity,
  SupplierEntity,
  UserEntity,
} from "../entities/entities";
import { AssistantConversationEntity } from "../Assistant/Assistant.entities";
import { newProposal } from "../Assistant/Helpers/Assistant.order-proposal";
import { runAsUser } from "../Shared/Tenant/Tenant.helpers";
import {
  ExplicitOrderChoice,
  LocalConfirmationContract,
  LocalSyntheticPreflight,
} from "./support/local-synthetic-preflight";
import { CustomerDal } from "../Partners/Customer/Dal/Customer.dal";
import { ProductDal } from "../Product/Dal/Product.dal";
import { PurchaseDal } from "../Transactions/Purchase/Dal/Purchase.dal";
import { PurchaseService } from "../Transactions/Purchase/Service/Purchase.servise";
import { SaleDal, SaleTx } from "../Transactions/Sale/Dal/Sale.dal";
import { SaleService } from "../Transactions/Sale/Service/Sale.servise";
import { ClosingDal } from "../Closing/Dal/Closing.dal";
import { ClosingService } from "../Closing/Service/Closing.servise";
import { LocalSyntheticCommit } from "./support/local-synthetic-commit";
const url = process.env["DATABASE_URL"];
(url ? describe : describe.skip)(
  "local-only synthetic preflight and atomic commit in disposable schema",
  () => {
    const schema = `preflight_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
    let ds: DataSource,
      owner: number,
      foreign: number,
      season: SeasonEntity,
      customer: CustomerEntity,
      supplier: SupplierEntity,
      product: ProductEntity,
      boxes: BoxEntity[],
      conversation: AssistantConversationEntity,
      state: ChatOrderProposal,
      preflight: LocalSyntheticPreflight;
    const active: ExplicitOrderChoice = {
      mode: SaleMode.PreOrder,
      status: OrderStatus.Active,
    };
    beforeAll(async () => {
      const c = new Client({ connectionString: url });
      await c.connect();
      await c.query(`CREATE SCHEMA "${schema}"`);
      await c.end();
      ds = new DataSource(
        buildDataSourceOptions({ ...process.env, DB_SCHEMA: schema }),
      );
      await ds.initialize();
      await LocalSyntheticCommit.install(ds);
      owner = (
        await ds.getRepository(UserEntity).save({
          email: "preflight-owner@example.test",
          passwordHash: "local-only",
        })
      ).id;
      foreign = (
        await ds.getRepository(UserEntity).save({
          email: "preflight-foreign@example.test",
          passwordHash: "local-only",
        })
      ).id;
    }, 60000);
    afterAll(async () => {
      await ds?.destroy();
      const c = new Client({ connectionString: url });
      await c.connect();
      await c.query(`DROP SCHEMA "${schema}" CASCADE`);
      await c.end();
    });
    beforeEach(async () => {
      await runAsUser(owner, async () => {
        await ds.query(
          "TRUNCATE local_test_confirmation,local_test_receipt,product_category,supplier,customer,assistant_conversation CASCADE",
        );
        const cat = await ds
          .getRepository(ProductCategoryEntity)
          .save({ userId: owner, name: "קטגוריית דמה" });
        season = await ds.getRepository(SeasonEntity).save({
          userId: owner,
          categoryId: cat.id,
          name: "עונת דמה",
          year: 2026,
          startDate: 1,
          endDate: 2,
          active: true,
        });
        customer = await ds
          .getRepository(CustomerEntity)
          .save({ userId: owner, name: "לקוח דמה" });
        supplier = await ds
          .getRepository(SupplierEntity)
          .save({ userId: owner, name: "ספק דמה" });
        product = await ds.getRepository(ProductEntity).save({
          userId: owner,
          categoryId: cat.id,
          supplierId: supplier.id,
          name: "ענב דמה",
          grade: "regular",
          basePrice: 9,
        });
        const receipt = await ds.getRepository(GoodsReceiptEntity).save({
          userId: owner,
          seasonId: season.id,
          supplierId: supplier.id,
          type: GoodsType.Regular,
          receivedAt: 1,
        });
        boxes = await ds.getRepository(BoxEntity).save(
          [10, 10, 10, 12].map((itemCount) => ({
            userId: owner,
            seasonId: season.id,
            productId: product.id,
            goodsReceiptId: receipt.id,
            itemCount,
          })),
        );
        conversation = await ds
          .getRepository(AssistantConversationEntity)
          .save({
            userId: owner,
            kind: "order_proposal",
            title: "local test",
            createdAt: 1,
            updatedAt: 1,
          });
        state = {
          ...newProposal({
            ownerId: owner,
            conversationId: conversation.id,
            draftId: randomUUID(),
          }),
          revision: 2,
          seasonId: season.id,
          customerId: customer.id,
          lines: [{ packId: 100000, cartons: 2 }],
          provenance: {
            season: "message",
            customer: "message",
            lines: "message",
          },
        };
        await ds.query(
          'INSERT INTO assistant_order_proposal ("conversationId","userId","draftId","catalogVersion",revision,state) VALUES ($1,$2,$3,1,2,$4)',
          [conversation.id, owner, state.id, JSON.stringify(state)],
        );
        preflight = new LocalSyntheticPreflight(ds, [
          {
            packId: 100000,
            productId: product.id,
            supplierId: supplier.id,
            unitsPerCarton: 10,
          },
        ]);
      });
    });
    const inspect = (choice = active) =>
      runAsUser(owner, () => preflight.inspect(conversation.id, 2, choice));
    const mutate = async (patch: Partial<ChatOrderProposal>) => {
      state = { ...state, ...patch };
      await ds.query(
        'UPDATE assistant_order_proposal SET state=$1 WHERE "conversationId"=$2',
        [JSON.stringify(state), conversation.id],
      );
    };
    const counts = () =>
      ds.query(
        "SELECT (SELECT count(*) FROM sale) sales,(SELECT count(*) FROM box) boxes,(SELECT count(*) FROM payment) payments,(SELECT count(*) FROM assistant_token_ledger) ledger",
      );
    const atomic = () => new LocalSyntheticCommit(ds, preflight);
    const issue = () =>
      runAsUser(owner, async () => atomic().issue(await inspect()));
    const commit = (p: { id: string; fingerprint: string }, fail = false) =>
      runAsUser(owner, () => atomic().commit(p.id, p.fingerprint, fail));
    const receiptCount = async () =>
      Number(
        (await ds.query("SELECT count(*) FROM local_test_receipt"))[0].count,
      );
    it("atomic synthetic commit persists exact sales and a durable retry receipt across a new connection", async () => {
      const proof = await issue();
      const receipt = await commit(proof);
      expect(receipt.boxIds).toEqual(boxes.slice(0, 2).map((b) => b.id));
      expect(receipt.saleIds).toHaveLength(2);
      expect(receipt.total).toBe(180);
      const other = new DataSource(
        buildDataSourceOptions({ ...process.env, DB_SCHEMA: schema }),
      );
      await other.initialize();
      try {
        const retry = await runAsUser(owner, () =>
          new LocalSyntheticCommit(
            other,
            new LocalSyntheticPreflight(other, []),
          ).commit(proof.id, proof.fingerprint),
        );
        expect(retry).toEqual(receipt);
      } finally {
        await other.destroy();
      }
      expect(await ds.getRepository(SaleEntity).count()).toBe(2);
      expect(await receiptCount()).toBe(1);
    });
    it("concurrent duplicate submits return one durable receipt and insert once", async () => {
      const proof = await issue();
      const receipts = await Promise.all([
        commit(proof),
        commit(proof),
        commit(proof),
      ]);
      expect(receipts[1]).toEqual(receipts[0]);
      expect(receipts[2]).toEqual(receipts[0]);
      expect(await ds.getRepository(SaleEntity).count()).toBe(2);
      expect(await receiptCount()).toBe(1);
    });
    it("failure after sale insertion rolls back sales and receipt, leaving confirmation retryable", async () => {
      const proof = await issue();
      await expect(commit(proof, true)).rejects.toThrow(
        "synthetic_failure_after_sales",
      );
      expect(await ds.getRepository(SaleEntity).count()).toBe(0);
      expect(await receiptCount()).toBe(0);
      expect(
        (
          await ds.query(
            "SELECT receipt FROM local_test_confirmation WHERE id=$1",
            [proof.id],
          )
        )[0].receipt,
      ).toBeNull();
      await commit(proof);
      expect(await ds.getRepository(SaleEntity).count()).toBe(2);
    });
    it("different confirmations of one business Draft cannot create duplicate orders", async () => {
      const manifest = await inspect({ ...active, status: OrderStatus.Draft });
      const [a, b] = await runAsUser(owner, () =>
        Promise.all([atomic().issue(manifest), atomic().issue(manifest)]),
      );
      const attempts = await Promise.allSettled([commit(a), commit(b)]);
      expect(attempts.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(await receiptCount()).toBe(1);
      expect(await ds.getRepository(SaleEntity).count()).toBe(2);
    });
    it("two distinct proposals cannot reserve the same cartons", async () => {
      const a = await issue();
      const second = await ds.getRepository(AssistantConversationEntity).save({
        userId: owner,
        kind: "order_proposal",
        title: "second local test",
        createdAt: 1,
        updatedAt: 1,
      });
      const next = { ...state, id: randomUUID(), conversationId: second.id };
      await ds.query(
        'INSERT INTO assistant_order_proposal ("conversationId","userId","draftId","catalogVersion",revision,state) VALUES ($1,$2,$3,1,2,$4)',
        [second.id, owner, next.id, JSON.stringify(next)],
      );
      const b = await runAsUser(owner, async () =>
        atomic().issue(await preflight.inspect(second.id, 2, active)),
      );
      const attempts = await Promise.allSettled([commit(a), commit(b)]);
      expect(attempts.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(await ds.getRepository(SaleEntity).count()).toBe(2);
      expect(await receiptCount()).toBe(1);
    });
    it("current price or proposal revision changes reject unconsumed confirmations without sales", async () => {
      const proof = await issue();
      await ds
        .getRepository(ProductEntity)
        .update(product.id, { basePrice: 10 });
      await expect(commit(proof)).rejects.toThrow("stale_confirmation");
      await ds
        .getRepository(ProductEntity)
        .update(product.id, { basePrice: 9 });
      await ds.query(
        'UPDATE assistant_order_proposal SET revision=3 WHERE "conversationId"=$1',
        [conversation.id],
      );
      await expect(commit(proof)).rejects.toThrow("stale_or_invalid_proposal");
      expect(await ds.getRepository(SaleEntity).count()).toBe(0);
      expect(await receiptCount()).toBe(0);
    });
    it("wrong tenant, wrong proof and expired confirmation cannot write", async () => {
      const proof = await issue();
      await expect(
        runAsUser(foreign, () => atomic().commit(proof.id, proof.fingerprint)),
      ).rejects.toThrow("invalid_confirmation");
      await expect(commit({ ...proof, fingerprint: "bad" })).rejects.toThrow(
        "invalid_confirmation",
      );
      await ds.query(
        "UPDATE local_test_confirmation SET expires=0 WHERE id=$1",
        [proof.id],
      );
      await expect(commit(proof)).rejects.toThrow("expired_confirmation");
      expect(await ds.getRepository(SaleEntity).count()).toBe(0);
    });
    it("a previously saved proposal cannot create another business Draft through a newer revision", async () => {
      const manifest = await inspect({ ...active, status: OrderStatus.Draft });
      const first = await runAsUser(owner, () => atomic().issue(manifest));
      await commit(first);
      await mutate({ revision: 3 });
      await ds.query(
        'UPDATE assistant_order_proposal SET revision=3 WHERE "conversationId"=$1',
        [conversation.id],
      );
      const next = await runAsUser(owner, async () =>
        atomic().issue(
          await preflight.inspect(conversation.id, 3, manifest.choice),
        ),
      );
      await expect(commit(next)).rejects.toThrow();
      expect(await ds.getRepository(SaleEntity).count()).toBe(2);
      expect(await receiptCount()).toBe(1);
    });
    it("competing lock-respecting sales writer wins first and blocks stale confirmation", async () => {
      const proof = await issue();
      const runner = ds.createQueryRunner();
      await runner.connect();
      await runner.startTransaction();
      try {
        await runner.query("SELECT id FROM box WHERE id=$1 FOR UPDATE", [
          boxes[0].id,
        ]);
        await runner.manager.getRepository(SaleEntity).save({
          userId: owner,
          seasonId: season.id,
          customerId: customer.id,
          boxId: boxes[0].id,
          mode: SaleMode.PreOrder,
          status: OrderStatus.Active,
          quantity: 10,
          createdAt: 1,
        });
        const attempt = commit(proof);
        // Attach rejection handling immediately while the transaction holds the box lock.
        const settled = attempt.then(
          () => "unexpected success",
          () => "refused",
        );
        let blocked = false;
        for (let n = 0; n < 100; n++) {
          const rows = await ds.query(
            "SELECT pid FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE '%SELECT id FROM box%'",
          );
          if (rows.length) {
            blocked = true;
            break;
          }
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
        expect(blocked).toBe(true);
        await runner.commitTransaction();
        expect(await settled).toBe("refused");
      } finally {
        if (runner.isTransactionActive) await runner.rollbackTransaction();
        await runner.release();
      }
      expect(await ds.getRepository(SaleEntity).count()).toBe(1);
      expect(await receiptCount()).toBe(0);
    });
    const actualSales = () =>
      new SaleService(new SaleDal(ds, ds.getRepository(SaleEntity)));
    const saleInput = (boxId = boxes[0].id) => ({
      seasonId: season.id,
      customerId: customer.id,
      mode: SaleMode.PreOrder,
      lines: [{ boxId }],
    });
    const actualClosingDal = () =>
      new ClosingDal(
        ds,
        ds.getRepository(BoxEntity),
        ds.getRepository(SaleEntity),
        ds.getRepository(SeasonEntity),
      );
    it("actual closing rechecks a sale committed after its availability read", async () => {
      const dal = actualClosingDal();
      const apply = dal.apply.bind(dal);
      jest.spyOn(dal, "apply").mockImplementation(async (plan) => {
        await actualSales().create(saleInput());
        return apply(plan);
      });
      await expect(
        runAsUser(owner, () =>
          new ClosingService(dal).approve({
            seasonId: season.id,
            boxIds: [boxes[0].id],
          }),
        ),
      ).rejects.toThrow();
      expect(
        (await ds.getRepository(BoxEntity).findOneByOrFail({ id: boxes[0].id }))
          .closedAs,
      ).toBeNull();
      expect(await ds.getRepository(SaleEntity).count()).toBe(1);
    });
    it("shared actual sale operation returns internal identity but ordinary response/defaults stay unchanged", async () => {
      const result = await runAsUser(owner, () =>
        actualSales().create(saleInput()),
      );
      expect(result).toEqual({ linesSaved: 1, total: 90 });
      const row = await ds
        .getRepository(SaleEntity)
        .findOneByOrFail({ boxId: boxes[0].id });
      expect(row.status).toBe(OrderStatus.Active);
      expect(row.overridePrice).toBeNull();
      const internal = await runAsUser(owner, () =>
        ds.transaction((m) =>
          actualSales().createInTransaction(
            new SaleTx(m),
            saleInput(boxes[1].id),
          ),
        ),
      );
      expect(internal.saleIds).toHaveLength(1);
      expect(internal.transactionId).toMatch(/^[0-9a-f-]{36}$/);
      expect(internal.result).toEqual(result);
    });
    it("shared actual sale operation participates in caller rollback without nested commit", async () => {
      await expect(
        runAsUser(owner, () =>
          ds.transaction(async (m) => {
            await actualSales().createInTransaction(new SaleTx(m), saleInput());
            throw new Error("caller_failed");
          }),
        ),
      ).rejects.toThrow("caller_failed");
      expect(await ds.getRepository(SaleEntity).count()).toBe(0);
    });
    it("actual concurrent normal creates cannot claim one carton twice", async () => {
      const results = await runAsUser(owner, () =>
        Promise.allSettled([
          actualSales().create(saleInput()),
          actualSales().create(saleInput()),
        ]),
      );
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(await ds.getRepository(SaleEntity).count()).toBe(1);
    });
    it("actual order activation and update preserve claim checks", async () => {
      await runAsUser(owner, async () => {
        await actualSales().create({
          ...saleInput(),
          status: OrderStatus.Draft,
        });
        const draft = await ds
          .getRepository(SaleEntity)
          .findOneByOrFail({ boxId: boxes[0].id });
        await actualSales().create(saleInput());
        await expect(actualSales().activateGroup(draft.id)).rejects.toThrow();
        await expect(
          actualSales().update(draft.id, {
            ...saleInput(),
            expectedRevision: 0,
            status: OrderStatus.Active,
          }),
        ).rejects.toThrow();
        await actualSales().update(draft.id, {
          ...saleInput(boxes[1].id),
          expectedRevision: 0,
          status: OrderStatus.Draft,
        });
        await actualSales().activateGroup(draft.id);
      });
      expect(
        (
          await ds
            .getRepository(SaleEntity)
            .find({ where: { boxId: boxes[1].id } })
        )[0].status,
      ).toBe(OrderStatus.Active);
    });
    it("actual closing retains its policy excluding business Draft and normal sale refuses after closing", async () => {
      await runAsUser(owner, async () => {
        await actualSales().create({
          ...saleInput(),
          status: OrderStatus.Draft,
        });
        await expect(
          new ClosingService(actualClosingDal()).approve({
            seasonId: season.id,
            boxIds: [boxes[0].id],
          }),
        ).rejects.toThrow();
        await new ClosingService(actualClosingDal()).approve({
          seasonId: season.id,
          boxIds: [boxes[1].id],
        });
        await expect(
          actualSales().create(saleInput(boxes[1].id)),
        ).rejects.toThrow();
      });
    });
    it("actual product repricing pins old normal sales without changing totals; explicit price stays explicit", async () => {
      await runAsUser(owner, async () => {
        await actualSales().create(saleInput());
        await actualSales().create({
          ...saleInput(boxes[1].id),
          lines: [{ boxId: boxes[1].id, overridePrice: 8 }],
        });
        const dal = new ProductDal(
          ds.getRepository(ProductEntity),
          ds.getRepository(SupplierEntity),
          ds.getRepository(SaleEntity),
          ds.getRepository(BoxEntity),
          ds.getRepository(PurchaseLineEntity),
        );
        await dal.update(product.id, { basePrice: 12 }, 9);
        const rows = await ds
          .getRepository(SaleEntity)
          .find({ order: { id: "ASC" } });
        expect(rows.map((r) => r.overridePrice)).toEqual([9, 8]);
        expect((await actualSales().create(saleInput(boxes[2].id))).total).toBe(
          120,
        );
      });
    });
    it("actual purchase undo refuses boxes referenced by an order, including Draft", async () => {
      await runAsUser(owner, async () => {
        const service = new PurchaseService(
          new PurchaseDal(
            ds,
            ds.getRepository(PurchaseEntity),
            ds.getRepository(PurchaseLineEntity),
            ds.getRepository(ProductEntity),
          ),
          ds.getRepository(SeasonEntity),
          ds.getRepository(SupplierEntity),
        );
        const purchase = await service.create({
          seasonId: season.id,
          supplierId: supplier.id,
          type: GoodsType.Regular,
          status: PurchaseStatus.Active,
          lines: [
            {
              productId: product.id,
              boxCount: 1,
              itemsPerBox: 10,
              unitCost: 2,
            },
          ],
        });
        await service.arriveLine(purchase.id, purchase.lines[0].id, {
          boxCount: 1,
          expectedRevision: purchase.revision,
        });
        const receipt = await ds
          .getRepository(GoodsReceiptEntity)
          .findOneByOrFail({ purchaseId: purchase.id });
        const box = await ds
          .getRepository(BoxEntity)
          .findOneByOrFail({ goodsReceiptId: receipt.id });
        await actualSales().create({
          ...saleInput(box.id),
          status: OrderStatus.Draft,
        });
        await expect(
          service.undoArrival(purchase.id, purchase.lines[0].id),
        ).rejects.toThrow();
        expect(await ds.getRepository(BoxEntity).existsBy({ id: box.id })).toBe(
          true,
        );
      });
    });
    it("closing conflict rolls back the entire mixed plan without moving any other carton", async () => {
      const dal = actualClosingDal();
      const apply = dal.apply.bind(dal);
      jest.spyOn(dal, "apply").mockImplementation(async (plan) => {
        await actualSales().create(saleInput());
        return apply(plan);
      });
      await expect(
        runAsUser(owner, () =>
          new ClosingService(dal).approve({
            seasonId: season.id,
            boxIds: boxes.slice(0, 2).map((b) => b.id),
          }),
        ),
      ).rejects.toThrow();
      expect(
        (await ds.getRepository(BoxEntity).find({ order: { id: "ASC" } })).map(
          (b) => b.seasonId,
        ),
      ).toEqual(boxes.map(() => season.id));
      expect(await ds.getRepository(SeasonEntity).count()).toBe(1);
    });
    it("closing rechecks foreign or moved cartons and refuses a repeated close", async () => {
      await runAsUser(owner, async () => {
        const dal = actualClosingDal();
        await expect(
          dal.apply({
            seasonId: season.id + 1000,
            keepIds: [],
            spoilIds: [boxes[0].id],
            discardIds: [],
            nextSeason: null,
          }),
        ).rejects.toThrow();
        await dal.apply({
          seasonId: season.id,
          keepIds: [],
          spoilIds: [boxes[0].id],
          discardIds: [],
          nextSeason: null,
        });
        await expect(
          dal.apply({
            seasonId: season.id,
            keepIds: [],
            spoilIds: [boxes[0].id],
            discardIds: [],
            nextSeason: null,
          }),
        ).rejects.toThrow();
      });
      await expect(
        runAsUser(foreign, () =>
          actualClosingDal().apply({
            seasonId: season.id,
            keepIds: [],
            spoilIds: [boxes[1].id],
            discardIds: [],
            nextSeason: null,
          }),
        ),
      ).rejects.toThrow();
    });
    const waitForIdentityWriter = async (fragment: string) => {
      for (let n = 0; n < 100; n++) {
        const rows = await ds.query(
          "SELECT pid FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE $1",
          [`%${fragment}%`],
        );
        if (rows.length) return;
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      throw new Error("expected_actual_identity_writer_to_wait");
    };
    it("manifest commit identity lock blocks actual customer archive until sale/receipt commit", async () => {
      const proof = await issue();
      let archive: Promise<unknown> | undefined;
      const original = SaleService.prototype.createInTransaction;
      const spy = jest
        .spyOn(SaleService.prototype, "createInTransaction")
        .mockImplementationOnce(async function (this: SaleService, tx, input) {
          const dal = new CustomerDal(
            ds.getRepository(CustomerEntity),
            ds.getRepository(SaleEntity),
            ds.getRepository(SeasonEntity),
            ds.getRepository(PaymentEntity),
          );
          archive = dal.deleteOrArchive(customer.id);
          await waitForIdentityWriter('FROM "customer"');
          return original.call(this, tx, input);
        });
      try {
        await commit(proof);
        expect(await archive).toEqual({ archived: true });
      } finally {
        spy.mockRestore();
      }
      expect(await receiptCount()).toBe(1);
      expect(await ds.getRepository(SaleEntity).count()).toBe(2);
    });
    it("manifest commit product lock blocks actual repricing and preserves explicit approved unit price", async () => {
      const proof = await issue();
      let edit: Promise<unknown> | undefined;
      const original = SaleService.prototype.createInTransaction;
      const spy = jest
        .spyOn(SaleService.prototype, "createInTransaction")
        .mockImplementationOnce(async function (this: SaleService, tx, input) {
          const dal = new ProductDal(
            ds.getRepository(ProductEntity),
            ds.getRepository(SupplierEntity),
            ds.getRepository(SaleEntity),
            ds.getRepository(BoxEntity),
            ds.getRepository(PurchaseLineEntity),
          );
          edit = dal.update(product.id, { basePrice: 12 }, 9);
          await waitForIdentityWriter('UPDATE "product"');
          return original.call(this, tx, input);
        });
      try {
        const receipt = await commit(proof);
        expect(receipt.total).toBe(180);
        await edit;
      } finally {
        spy.mockRestore();
      }
      expect(
        (await ds.getRepository(SaleEntity).find()).map((r) => r.overridePrice),
      ).toEqual([9, 9]);
      expect(
        (
          await ds
            .getRepository(ProductEntity)
            .findOneByOrFail({ id: product.id })
        ).basePrice,
      ).toBe(12);
    });
    it("archive or rename that wins before commit invalidates displayed manifest", async () => {
      const proof = await issue();
      await ds
        .getRepository(CustomerEntity)
        .update(customer.id, { name: "renamed local customer" });
      await expect(commit(proof)).rejects.toThrow("stale_confirmation");
      await ds
        .getRepository(CustomerEntity)
        .update(customer.id, { archivedAt: 1 });
      await expect(commit(proof)).rejects.toThrow(
        "season_or_customer_unavailable",
      );
      expect(await receiptCount()).toBe(0);
      expect(await ds.getRepository(SaleEntity).count()).toBe(0);
    });
    it("maps server pack to exact eligible owned cartons and computes current per-unit price without writes", async () => {
      const before = await counts();
      const x = await inspect();
      expect(x.lines[0].boxIds).toEqual(boxes.slice(0, 2).map((b) => b.id));
      expect(x.lines[0].boxIds).not.toContain(100000);
      expect(x.total).toBe(180);
      expect(x.lines[0].units).toBe(20);
      expect(x.effect).toBe("reserve_stock");
      expect(await counts()).toEqual(before);
    });
    it("requires explicit mode/status, never silently defaults Active", async () => {
      await expect(
        runAsUser(owner, () =>
          preflight.inspect(
            conversation.id,
            2,
            undefined as unknown as ExplicitOrderChoice,
          ),
        ),
      ).rejects.toThrow("explicit_order_choice_required");
      await expect(
        runAsUser(owner, () =>
          preflight.inspect(conversation.id, 2, {} as ExplicitOrderChoice),
        ),
      ).rejects.toThrow("explicit_order_choice_required");
      const draft = await inspect({ ...active, status: OrderStatus.Draft });
      expect(draft.effect).toBe("save_business_draft_without_reservation");
      expect(draft.fingerprint).not.toBe((await inspect()).fingerprint);
    });
    it("reads current price, invalidates a prior displayed manifest on price change", async () => {
      const a = await inspect();
      await ds
        .getRepository(ProductEntity)
        .update(product.id, { basePrice: 10 });
      const b = await inspect();
      expect(b.total).toBe(200);
      expect(b.fingerprint).not.toBe(a.fingerprint);
    });
    it("does not reuse sold cartons; insufficient stock refuses instead of changing pack size", async () => {
      await ds.getRepository(SaleEntity).save(
        boxes.slice(0, 2).map((b) => ({
          userId: owner,
          seasonId: season.id,
          customerId: customer.id,
          boxId: b.id,
          mode: SaleMode.PreOrder,
          status: OrderStatus.Active,
          quantity: 10,
          createdAt: 1,
        })),
      );
      await expect(inspect()).rejects.toThrow("stock_or_quantity_unavailable");
    });
    it("ignores draft sale claims, but never closed boxes", async () => {
      await ds.getRepository(SaleEntity).save({
        userId: owner,
        seasonId: season.id,
        customerId: customer.id,
        boxId: boxes[0].id,
        mode: SaleMode.PreOrder,
        status: OrderStatus.Draft,
        quantity: 10,
        createdAt: 1,
      });
      expect((await inspect()).lines[0].boxIds[0]).toBe(boxes[0].id);
      await ds.getRepository(BoxEntity).update(
        boxes.slice(0, 2).map((b) => b.id),
        { closedAs: "spoiled" as BoxEntity["closedAs"] },
      );
      await expect(inspect()).rejects.toThrow();
    });
    it("rejects archived customer, inactive season, archived product and supplier", async () => {
      const checks: [() => Promise<unknown>, () => Promise<unknown>][] = [
        [
          () =>
            ds
              .getRepository(CustomerEntity)
              .update(customer.id, { archivedAt: 1 }),
          () =>
            ds
              .getRepository(CustomerEntity)
              .update(customer.id, { archivedAt: null }),
        ],
        [
          () =>
            ds.getRepository(SeasonEntity).update(season.id, { active: false }),
          () =>
            ds.getRepository(SeasonEntity).update(season.id, { active: true }),
        ],
        [
          () =>
            ds
              .getRepository(ProductEntity)
              .update(product.id, { archivedAt: 1 }),
          () =>
            ds
              .getRepository(ProductEntity)
              .update(product.id, { archivedAt: null }),
        ],
        [
          () =>
            ds
              .getRepository(SupplierEntity)
              .update(supplier.id, { archivedAt: 1 }),
          () =>
            ds
              .getRepository(SupplierEntity)
              .update(supplier.id, { archivedAt: null }),
        ],
      ];
      for (const [set, undo] of checks) {
        await set();
        await expect(inspect()).rejects.toThrow();
        await undo();
      }
    });
    it("foreign tenant cannot inspect or substitute proposal ownership", async () => {
      await expect(
        runAsUser(foreign, () => preflight.inspect(conversation.id, 2, active)),
      ).rejects.toThrow("proposal_not_found");
      await mutate({ ownerId: foreign });
      await expect(inspect()).rejects.toThrow();
    });
    it("rejects revision conflict, cancelled/pending state and duplicate products", async () => {
      await expect(
        runAsUser(owner, () => preflight.inspect(conversation.id, 1, active)),
      ).rejects.toThrow("stale_or_invalid_proposal");
      for (const patch of [
        { cancelled: true },
        { pending: { slot: "request" as const, text: "צריך לתקן" } },
        {
          lines: [
            { packId: 100000, cartons: 1 },
            { packId: 100000, cartons: 1 },
          ],
        },
      ]) {
        const old = structuredClone(state);
        await mutate(patch);
        await expect(inspect()).rejects.toThrow();
        await mutate(old);
      }
    });
    it("ambiguous binding and foreign product linkage fail closed", async () => {
      const p = new LocalSyntheticPreflight(ds, [
        {
          packId: 100000,
          productId: product.id,
          supplierId: supplier.id,
          unitsPerCarton: 10,
        },
        {
          packId: 100000,
          productId: product.id,
          supplierId: supplier.id,
          unitsPerCarton: 12,
        },
      ]);
      await expect(
        runAsUser(owner, () => p.inspect(conversation.id, 2, active)),
      ).rejects.toThrow("ambiguous_pack_binding");
      await ds
        .getRepository(ProductEntity)
        .update(product.id, { userId: foreign });
      await expect(inspect()).rejects.toThrow(
        "product_or_supplier_unavailable",
      );
    });
    it("rejects malformed server metadata before iterating lines", async () => {
      const original = structuredClone(state);
      for (const patch of [
        { lines: null },
        { lines: [null] },
        { lines: {} },
        { revision: -1 },
        { id: "different" },
        { provenance: null },
      ]) {
        await mutate(patch as unknown as Partial<ChatOrderProposal>);
        await expect(inspect()).rejects.toThrow();
        await mutate(original);
      }
    });
    it("excludes cartons whose receipt belongs to another tenant, season or supplier", async () => {
      const id = boxes[0].goodsReceiptId;
      const receipt = await ds
        .getRepository(GoodsReceiptEntity)
        .findOneByOrFail({ id });
      const otherSupplier = await ds
        .getRepository(SupplierEntity)
        .save({ userId: owner, name: "other synthetic supplier" });
      const otherSeason = await ds.getRepository(SeasonEntity).save({
        userId: owner,
        categoryId: season.categoryId,
        name: "other synthetic season",
        year: 2027,
        startDate: 3,
        endDate: 4,
        active: true,
      });
      for (const patch of [
        { userId: foreign },
        { seasonId: otherSeason.id },
        { supplierId: otherSupplier.id },
      ]) {
        await ds.getRepository(GoodsReceiptEntity).update(id, patch);
        await expect(inspect()).rejects.toThrow(
          "stock_or_quantity_unavailable",
        );
        await ds.getRepository(GoodsReceiptEntity).save(receipt);
      }
    });
    it("exact box replacement invalidates an issued confirmation even at identical total", async () => {
      const first = await inspect();
      await ds
        .getRepository(BoxEntity)
        .update(boxes[0].id, { closedAs: "spoiled" as BoxEntity["closedAs"] });
      const current = await inspect();
      expect(current.total).toBe(first.total);
      expect(current.lines[0].boxIds).not.toEqual(first.lines[0].boxIds);
      await runAsUser(owner, async () => {
        const contract = new LocalConfirmationContract();
        const issued = contract.issue(first);
        expect(() =>
          contract.validate(issued.id, issued.fingerprint, current),
        ).toThrow("confirmation_expired_used_or_stale");
      });
    });
    it("current price and explicit status require a newly issued confirmation", async () => {
      const first = await inspect();
      await ds
        .getRepository(ProductEntity)
        .update(product.id, { basePrice: 11.25 });
      const current = await inspect();
      const draft = await inspect({ ...active, status: OrderStatus.Draft });
      await runAsUser(owner, async () => {
        const contract = new LocalConfirmationContract();
        const issued = contract.issue(first);
        for (const next of [current, draft]) {
          expect(() =>
            contract.validate(issued.id, issued.fingerprint, next),
          ).toThrow("confirmation_expired_used_or_stale");
        }
      });
    });
    it("confirmation is tenant-bound and only one concurrent local validation succeeds", async () => {
      const manifest = await inspect();
      const contract = new LocalConfirmationContract();
      const issued = await runAsUser(owner, async () =>
        contract.issue(manifest),
      );
      await runAsUser(foreign, async () => {
        expect(() => contract.issue(manifest)).toThrow("invalid_manifest");
        expect(() =>
          contract.validate(issued.id, issued.fingerprint, manifest),
        ).toThrow();
      });
      const attempts = await runAsUser(owner, () =>
        Promise.allSettled([
          Promise.resolve().then(() =>
            contract.validate(issued.id, issued.fingerprint, manifest),
          ),
          Promise.resolve().then(() =>
            contract.validate(issued.id, issued.fingerprint, manifest),
          ),
        ]),
      );
      expect(attempts.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    });
    it("displayed identity changes invalidate confirmation while carton quantity stays fixed", async () => {
      const first = await inspect();
      for (const [repo, id, name] of [
        [CustomerEntity, customer.id, "new customer name"],
        [ProductEntity, product.id, "new product name"],
      ] as const) {
        await ds
          .createQueryBuilder()
          .update(repo)
          .set({ name })
          .where("id = :id", { id })
          .execute();
        const next = await inspect();
        expect(next.fingerprint).not.toBe(first.fingerprint);
        expect(next.lines[0].cartons).toBe(2);
      }
    });
    it("inspection preserves complete business table contents, not just row counts", async () => {
      const snapshot = async () => {
        const result = [];
        for (const table of [
          "sale",
          "box",
          "payment",
          "goods_receipt",
          "customer",
          "product",
          "supplier",
          "season",
          "assistant_order_proposal",
          "assistant_token_ledger",
        ])
          result.push(
            await ds.query(
              `SELECT to_jsonb(t) AS row FROM ${table} t ORDER BY to_jsonb(t)::text`,
            ),
          );
        return result;
      };
      const before = await snapshot();
      await inspect();
      await inspect({ ...active, status: OrderStatus.Draft });
      expect(await snapshot()).toEqual(before);
    });
    it("local confirmation simulator rejects changed payload, bad proof, replay and expiry; never writes orders", async () => {
      const before = await counts(),
        manifest = await inspect();
      let now = 1000;
      const contract = new LocalConfirmationContract(() => now);
      await runAsUser(owner, async () => {
        const proof = contract.issue(manifest);
        expect(
          contract.validate(proof.id, proof.fingerprint, manifest),
        ).toEqual({ validated: true, writesPerformed: 0 });
        expect(() =>
          contract.validate(proof.id, proof.fingerprint, manifest),
        ).toThrow();
        const stale = contract.issue(manifest);
        expect(() => contract.validate(stale.id, "bad", manifest)).toThrow();
        expect(() =>
          contract.validate(stale.id, stale.fingerprint, {
            ...manifest,
            total: 1,
          }),
        ).toThrow();
        expect(() =>
          contract.validate(stale.id, stale.fingerprint, {
            ...manifest,
            choice: { ...active, status: OrderStatus.Draft },
          }),
        ).toThrow();
        now += 60001;
        expect(() =>
          contract.validate(stale.id, stale.fingerprint, manifest),
        ).toThrow();
      });
      expect(await counts()).toEqual(before);
    });
  },
);
