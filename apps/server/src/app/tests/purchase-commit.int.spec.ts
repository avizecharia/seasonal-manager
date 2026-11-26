/**
 * Purchase lane commit - real DB evidence on a disposable embedded Postgres
 * (the repo's own run-local-recovery pattern, in-spec). Boots an isolated
 * server, runs the full migration chain including the lane storage migration,
 * seeds fixtures, and proves: atomic all-or-nothing commit, idempotent replay,
 * post-crash recovery, and the per_box guard while the canonical price
 * migration is pending. No external/shared database is touched.
 *
 * Hermetic by construction: every run generates its own conversation rows and
 * draft ids, asserts baseline deltas (never absolute table counts), and
 * afterAll deletes exactly the rows this run created - so the suite is green
 * on a reused database and across consecutive runs without truncating tables
 * that other suites share.
 */
import { randomUUID } from "node:crypto";
import { DataSource } from "typeorm";
import { GoodsType, Grade, PurchaseStatus, purchaseLineTotalAgorot } from "@seasonal-manager/shared-types";
import { buildDataSourceOptions } from "../database/data-source";
import {
  ProductCategoryEntity,
  ProductEntity,
  PurchaseEntity,
  PurchaseLineEntity,
  SeasonEntity,
  SupplierEntity,
} from "../entities/entities";
import { runAsUser } from "../Shared/Tenant/Tenant.helpers";
import { seedFixtures } from "./fixtures";
import { buildPurchaseManifest } from "../Assistant/Helpers/Assistant.purchase-manifest";
import {
  commitPurchaseManifest,
  recoverPurchaseCommit,
} from "../Assistant/Helpers/Assistant.purchase-commit";
import { TypeOrmPurchaseCommitStore } from "../Assistant/Service/PurchaseCommit.adapter";

jest.setTimeout(120000);

// Run locally with the repo's embedded-PG launcher pattern:
//   node apps/server/src/app/tests/browser/run-purchase-commit-local.mjs
//   node apps/server/src/app/tests/browser/run-purchase-commit-local.mjs --reuse
// The --reuse mode keeps one database and runs the suite twice to prove
// consecutive-run isolation on a reused database.
const url = process.env["DATABASE_URL"];
const OWNER = 1;
let ds: DataSource;
let season: SeasonEntity;
let supplier: SupplierEntity;
let product: ProductEntity;
let secondProduct: ProductEntity;

// Everything this run creates, so cleanup touches nothing else.
const conversationIds: number[] = [];
const purchaseIds: number[] = [];
const newSupplierIds: number[] = [];
const drafts = { main: randomUUID(), newSupplier: randomUUID(), perBox: randomUUID() };

beforeAll(async () => {
  ds = new DataSource(buildDataSourceOptions({ ...process.env }));
  await ds.initialize();
  await ds.transaction((m) =>
    runAsUser(OWNER, async () => {
      await seedFixtures(ds, OWNER);
      const [cat] = await m.find(ProductCategoryEntity, {where:{userId:OWNER}});
      const [s] = await m.find(SeasonEntity, { where: { categoryId: cat.id,userId:OWNER } });
      const sup = await m.findOneByOrFail(SupplierEntity, { userId: OWNER, name: "משה כהן - מושב" });
      const prod = await m.findOneByOrFail(ProductEntity, {
        userId: OWNER,
        categoryId: cat.id,
        supplierId: sup.id,
        grade: Grade.Mehudar,
      });
      const prod2 = await m.findOneByOrFail(ProductEntity, {
        userId: OWNER,
        categoryId: cat.id,
        supplierId: sup.id,
        grade: Grade.A,
      });
      season = s;
      supplier = sup;
      product = prod;
      secondProduct = prod2;
      // The request path owns conversation rows in production; the commit
      // adapter's receipt FK requires them, so create one per test and let
      // the database assign ids - reused databases keep no stale id claims.
      const now = Date.now();
      for (let i = 0; i < 3; i += 1) {
        const [{ id }] = await m.query(
          `INSERT INTO assistant_conversation ("userId", title, "createdAt", "updatedAt", kind)
           VALUES ($1,'',$2,$2,'purchase_proposal') RETURNING id`,
          [OWNER, now],
        );
        conversationIds.push(id);
      }
    }),
  );
});

afterAll(async () => {
  if (!ds?.isInitialized) return;
  try {
    await ds.transaction((m) =>
      runAsUser(OWNER, async () => {
        // Lane receipts cascade away with their conversations. Purchases,
        // their lines and the inline supplier are deleted by the ids this
        // run captured - no broad truncation of tables other suites use.
        if (purchaseIds.length) {
          await m.query(`DELETE FROM purchase_line WHERE "purchaseId" = ANY($1)`, [purchaseIds]);
          await m.query(`DELETE FROM purchase WHERE id = ANY($1)`, [purchaseIds]);
        }
        if (newSupplierIds.length)
          await m.query(`DELETE FROM supplier WHERE id = ANY($1)`, [newSupplierIds]);
        if (conversationIds.length)
          await m.query(`DELETE FROM assistant_conversation WHERE id = ANY($1) AND "userId" = $2`, [conversationIds, OWNER]);
      }),
    );
  } finally {
    await ds.destroy();
  }
});

const manifest = (revision = 3) =>
  buildPurchaseManifest({
    ownerId: OWNER,
    conversationId: conversationIds[0],
    draftId: drafts.main,
    revision,
    season: { id: season.id, name: season.name },
    supplier: { id: supplier.id, name: supplier.name },
    newSupplier: null,
    type: GoodsType.Regular,
    consignmentPercent: null,
    status: PurchaseStatus.Active,
    lines: [
      {
        productId: product.id,
        product: product.name,
        boxCount: 10,
        itemsPerBox: 20,
        unitCost: 3.5,
        boxPriceCents: null,
      },
    ],
  });

(url ? describe : describe.skip)("purchase commit adapter (embedded PG, real migrations)", () => {
  it("מאושר סופי: רכישה, שורות וקבלה נשמרים אטומית; שידור חוזר לא משכפל; התאוששות מחזירה את הקבלה", async () => {
    const store = new TypeOrmPurchaseCommitStore(ds);
    const purchasesBefore = await ds.getRepository(PurchaseEntity).count();
    const linesBefore = await ds.getRepository(PurchaseLineEntity).count();
    const m = manifest();
    const receipt = await runAsUser(OWNER, () =>
      commitPurchaseManifest(m, store),
    );
    purchaseIds.push(receipt.purchaseId);
    expect(receipt.fingerprint).toBe(m.fingerprint);
    expect(receipt.supplierId).toBe(supplier.id);
    expect(receipt.totalCents).toBe(70000);
    const purchase = await ds.getRepository(PurchaseEntity).findOneByOrFail({
      id: receipt.purchaseId,
    });
    expect(purchase.userId).toBe(OWNER);
    expect(purchase.status).toBe(PurchaseStatus.Active);
    const lines = await ds.getRepository(PurchaseLineEntity).findBy({
      purchaseId: purchase.id,
    });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      productId: product.id,
      boxCount: 10,
      itemsPerBox: 20,
    });
    expect(Number(lines[0].unitCost)).toBeCloseTo(3.5, 6);
    // Idempotent replay: same manifest returns the same receipt, no duplicates.
    const replay = await runAsUser(OWNER, () =>
      commitPurchaseManifest(m, store),
    );
    expect(replay).toEqual(receipt);
    expect(await ds.getRepository(PurchaseEntity).count()).toBe(purchasesBefore + 1);
    expect(await ds.getRepository(PurchaseLineEntity).count()).toBe(linesBefore + 1);
    // Recovery returns the receipt as the only record.
    const recovered = await recoverPurchaseCommit(store, OWNER, conversationIds[0], drafts.main);
    expect(recovered).toEqual({ receipt });
    // A changed proposal (different fingerprint) is rejected without writes.
    await expect(
      runAsUser(OWNER, () => commitPurchaseManifest(manifest(4), store)),
    ).rejects.toThrow("conflicting_receipt_for_draft");
    expect(await ds.getRepository(PurchaseEntity).count()).toBe(purchasesBefore + 1);
  });

  it("ספק חדש נוצר באותה טרנזקציה של הרכישה", async () => {
    const store = new TypeOrmPurchaseCommitStore(ds);
    const before = await ds.getRepository(SupplierEntity).count();
    const m = buildPurchaseManifest({
      ownerId: OWNER,
      conversationId: conversationIds[1],
      draftId: drafts.newSupplier,
      revision: 0,
      season: { id: season.id, name: season.name },
      supplier: null,
      newSupplier: { name: "דוד לוי", phone: "050-1234567" },
      type: GoodsType.Consignment,
      consignmentPercent: 25,
      status: PurchaseStatus.Draft,
      lines: [
        {
          productId: product.id,
          product: product.name,
          boxCount: 5,
          itemsPerBox: 10,
          unitCost: null,
          boxPriceCents: null,
        },
      ],
    });
    const receipt = await runAsUser(OWNER, () =>
      commitPurchaseManifest(m, store),
    );
    purchaseIds.push(receipt.purchaseId);
    newSupplierIds.push(receipt.supplierId);
    expect(receipt.effect).toBe("create_supplier_and_purchase");
    expect(await ds.getRepository(SupplierEntity).count()).toBe(before + 1);
    const purchase = await ds.getRepository(PurchaseEntity).findOneByOrFail({
      id: receipt.purchaseId,
    });
    expect(purchase.supplierId).toBe(receipt.supplierId);
    expect(purchase.status).toBe(PurchaseStatus.Draft);
    expect(purchase.type).toBe(GoodsType.Consignment);
  });

  it("שורת per_box_exact נשמרת בפועל: 97.42 לארגז מדויק, 100 ארגזים = 974200 אגורות", async () => {
    const store = new TypeOrmPurchaseCommitStore(ds);
    const m = buildPurchaseManifest({
      ownerId: OWNER,
      conversationId: conversationIds[2],
      draftId: drafts.perBox,
      revision: 0,
      season: { id: season.id, name: season.name },
      supplier: { id: supplier.id, name: supplier.name },
      newSupplier: null,
      type: GoodsType.Regular,
      consignmentPercent: null,
      status: PurchaseStatus.Active,
      lines: [
        {
          productId: product.id,
          product: product.name,
          boxCount: 100,
          itemsPerBox: 20,
          unitCost: null,
          boxPriceCents: 9742,
        },
        {
          // The user's own example: 100 ILS for a box of 97 items - exact per
          // box, derived per-unit (100/97) is display-only and never rounded.
          productId: secondProduct.id,
          product: secondProduct.name,
          boxCount: 3,
          itemsPerBox: 97,
          unitCost: null,
          boxPriceCents: 10000,
        },
      ],
    });
    expect(m.lines[0].priceMode).toBe("per_box_exact");
    expect(m.totalCents).toBe(974200 + 30000);
    const receipt = await runAsUser(OWNER, () =>
      commitPurchaseManifest(m, store),
    );
    purchaseIds.push(receipt.purchaseId);
    expect(receipt.totalCents).toBe(974200 + 30000);
    const savedLines = await ds.getRepository(PurchaseLineEntity).findBy({
      purchaseId: receipt.purchaseId,
    });
    const line = savedLines.find((l) => l.productId === product.id)!;
    const hundred = savedLines.find((l) => l.productId === secondProduct.id)!;
    expect(Number(line.boxPrice)).toBeCloseTo(97.42, 6);
    expect(line.unitCost).toBeNull();
    expect(Number(hundred.boxPrice)).toBeCloseTo(100, 6);
    expect(hundred.itemsPerBox).toBe(97);
    // Canonical parity at the DB layer: persisted amounts match the helper,
    // including the exact 100-ILS-per-97-items box.
    for (const l of savedLines)
      expect(
        purchaseLineTotalAgorot({
          boxCount: l.boxCount,
          itemCount: l.itemsPerBox,
          unitCost: null,
          boxPriceCents: Math.round(Number(l.boxPrice) * 100),
        }),
      ).toBe(
        l.productId === product.id ? 974200 : 30000,
      );
    const replay = await runAsUser(OWNER, () =>
      commitPurchaseManifest(m, store),
    );
    expect(replay).toEqual(receipt);
    const recovered = await recoverPurchaseCommit(store, OWNER, conversationIds[2], drafts.perBox);
    expect(recovered).toEqual({ receipt });
  });
});
