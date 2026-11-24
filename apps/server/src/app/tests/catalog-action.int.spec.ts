/**
 * Catalog action adapter - real DB evidence on a disposable embedded Postgres
 * (same in-spec harness as purchase-commit.int.spec.ts). Boots the full
 * migration chain, seeds fixtures, and proves the domain rules the chat
 * actions must keep: ownership filtering, duplicate names, archived-edit
 * blocks, delete-or-archive, product identity uniqueness, base-price history
 * preservation, group all-or-nothing rollback (the core's preview/commit
 * pattern), and tenant isolation.
 *
 * Hermetic: every run generates unique names, asserts baseline deltas (never
 * absolute counts), and afterAll deletes exactly the rows this run created.
 */
import { randomUUID } from 'node:crypto';
import { DataSource, EntityManager } from 'typeorm';
import { CustomerType, Grade, SaleMode, Species } from '@seasonal-manager/shared-types';
import { buildDataSourceOptions } from '../database/data-source';
import {
  BoxEntity,
  CustomerEntity,
  ProductEntity,
  SaleEntity,
  SeasonEntity,
  SupplierEntity,
} from '../entities/entities';
import { seedFixtures } from './fixtures';
import type {
  AssistantAction,
  AssistantActionContext,
} from '../Assistant/Actions/AssistantAction.contract';
import { CatalogActionAdapter } from '../Assistant/Actions/CatalogAction.adapter';

jest.setTimeout(120000);

const url = process.env['DATABASE_URL'];
const OWNER = 1; // the demo user the migrations insert
let OTHER = 0; // created in beforeAll
const NOW = 1_763_800_000_000;
const runId = randomUUID().slice(0, 8);
const adapter = new CatalogActionAdapter();
const ctx: AssistantActionContext = { ownerId: OWNER, now: NOW };

let ds: DataSource;
let season: SeasonEntity;
let supplier: SupplierEntity;
let product: ProductEntity;
let box: BoxEntity;

// Everything this run creates, so cleanup touches nothing else.
const customerIds: number[] = [];
const supplierIds: number[] = [];
const productIds: number[] = [];
const saleIds: number[] = [];
const uniq = (base: string) => `${base} ${runId}`;

const apply = (m: EntityManager, action: AssistantAction, c: AssistantActionContext = ctx) =>
  adapter.apply(m, action, c);

beforeAll(async () => {
  ds = new DataSource(buildDataSourceOptions({ ...process.env }));
  await ds.initialize();
  // Own statement, not inside a transaction: seedFixtures commits in its own
  // transaction on another connection, so the user row must be committed first.
  const [{ id: otherId }] = await ds.query(
    `INSERT INTO app_user (email, "passwordHash") VALUES ($1,'!') RETURNING id`,
    [`other-${runId}@seasonal.local`],
  );
  OTHER = otherId;
  await seedFixtures(ds, OWNER);
  await seedFixtures(ds, OTHER);
  await ds.transaction(async (m) => {
    season = await m.findOneByOrFail(SeasonEntity, { userId: OWNER, name: 'ארבעת המינים 2026' });
    supplier = await m.findOneByOrFail(SupplierEntity, { userId: OWNER, name: 'משה כהן - מושב' });
    product = await m.findOneByOrFail(ProductEntity, {
      userId: OWNER,
      categoryId: season.categoryId,
      supplierId: supplier.id,
      grade: Grade.Mehudar,
    });
    box = await m.findOneByOrFail(BoxEntity, { userId: OWNER, productId: product.id });
  });
});

afterAll(async () => {
  if (!ds?.isInitialized) return;
  try {
    await ds.transaction(async (m) => {
      if (saleIds.length) await m.query(`DELETE FROM sale WHERE id = ANY($1)`, [saleIds]);
      if (productIds.length) await m.query(`DELETE FROM product WHERE id = ANY($1)`, [productIds]);
      if (customerIds.length) await m.query(`DELETE FROM customer WHERE id = ANY($1)`, [customerIds]);
      if (supplierIds.length) await m.query(`DELETE FROM supplier WHERE id = ANY($1)`, [supplierIds]);
    });
  } finally {
    await ds.destroy();
  }
});

(url ? describe : describe.skip)('catalog action adapter (embedded PG, real migrations)', () => {
  it('יוצר לקוח, ספק ומוצר בקבוצה אחת עם ref מקומי שנפתר על ידי הליבה', async () => {
    const before = {
      customers: await ds.getRepository(CustomerEntity).count(),
      suppliers: await ds.getRepository(SupplierEntity).count(),
      products: await ds.getRepository(ProductEntity).count(),
    };
    const results = await ds.transaction(async (m) => {
      const out = [];
      const sup = await apply(m, {
        kind: 'supplier.create',
        ref: 'sup',
        input: { name: uniq('ספק קבוצה'), phone: '050-1234567' },
      });
      out.push(sup);
      // The core resolves {$ref:'sup'} to sup.createdId before the call.
      const prod = await apply(m, {
        kind: 'product.create',
        input: {
          seasonId: season.id,
          supplierId: sup.createdId,
          name: uniq('מוצר קבוצה'),
          species: Species.Etrog,
          grade: Grade.A,
          basePrice: 55,
        },
      });
      out.push(prod);
      out.push(
        await apply(m, {
          kind: 'customer.create',
          input: { name: uniq('לקוח קבוצה'), type: CustomerType.Private },
        }),
      );
      return out;
    });
    for (const r of results) expect(r.createdId).toEqual(expect.any(Number));
    supplierIds.push(results[0].createdId!);
    productIds.push(results[1].createdId!);
    customerIds.push(results[2].createdId!);
    const savedProduct = await ds.getRepository(ProductEntity).findOneByOrFail({
      id: results[1].createdId,
    });
    expect(savedProduct.supplierId).toBe(results[0].createdId);
    expect(savedProduct.userId).toBe(OWNER);
    expect(savedProduct.carryOver).toBe(true);
    expect(savedProduct.alertThreshold).toBe(0);
    expect(await ds.getRepository(CustomerEntity).count()).toBe(before.customers + 1);
    expect(await ds.getRepository(SupplierEntity).count()).toBe(before.suppliers + 1);
    expect(await ds.getRepository(ProductEntity).count()).toBe(before.products + 1);
  });

  it('כשל באמצע הקבוצה מבטל הכל: לא נשמר דבר (דפוס הטרנזקציה האטומית של הליבה)', async () => {
    const before = {
      customers: await ds.getRepository(CustomerEntity).count(),
      suppliers: await ds.getRepository(SupplierEntity).count(),
    };
    await expect(
      ds.transaction(async (m) => {
        await apply(m, { kind: 'customer.create', input: { name: uniq('לקוח מתבטל') } });
        await apply(m, { kind: 'supplier.create', input: { name: uniq('ספק מתבטל') } });
        // Same active supplier name again in the same group: the domain
        // duplicate rule throws, the transaction rolls back both creates.
        await apply(m, { kind: 'supplier.create', input: { name: uniq('ספק מתבטל') } });
      }),
    ).rejects.toThrow('ספק בשם זה כבר קיים');
    expect(await ds.getRepository(CustomerEntity).count()).toBe(before.customers);
    expect(await ds.getRepository(SupplierEntity).count()).toBe(before.suppliers);
  });

  it('תצוגה מקדימה (טרנזקציית rollback בלבד) לא משאירה רשומות', async () => {
    const before = await ds.getRepository(CustomerEntity).count();
    await expect(
      ds.transaction(async (m) => {
        const r = await apply(m, { kind: 'customer.create', input: { name: uniq('לקוח תצוגה') } });
        expect(r.createdId).toEqual(expect.any(Number));
        throw new Error('preview_rollback');
      }),
    ).rejects.toThrow('preview_rollback');
    expect(await ds.getRepository(CustomerEntity).count()).toBe(before);
  });

  it('לקוח בשם כפול נדחה; שם זהה אצל משתמש אחר מותר (בידוד דיירים)', async () => {
    const name = uniq('לקוח כפול');
    const first = await ds.transaction((m) => apply(m, { kind: 'customer.create', input: { name } }));
    customerIds.push(first.createdId!);
    await expect(
      ds.transaction((m) => apply(m, { kind: 'customer.create', input: { name } })),
    ).rejects.toThrow('לקוח בשם זה כבר קיים');
    const other = await ds.transaction((m) =>
      apply(m, { kind: 'customer.create', input: { name } }, { ownerId: OTHER, now: NOW }),
    );
    customerIds.push(other.createdId!);
  });

  it('עריכת לקוח בארכיון נחסמת; שחזור פותח עריכה מחדש', async () => {
    const created = await ds.transaction((m) =>
      apply(m, { kind: 'customer.create', input: { name: uniq('לקוח ארכיון') } }),
    );
    customerIds.push(created.createdId!);
    await ds
      .getRepository(CustomerEntity)
      .update({ id: created.createdId }, { archivedAt: NOW });
    await expect(
      ds.transaction((m) =>
        apply(m, {
          kind: 'customer.update',
          targetId: created.createdId,
          input: { phone: '050-9999999' },
        }),
      ),
    ).rejects.toThrow('הלקוח בארכיון - שחזרו אותו מהארכיון כדי לערוך');
    await ds.transaction((m) => apply(m, { kind: 'customer.restore', targetId: created.createdId }));
    const updated = await ds.transaction((m) =>
      apply(m, {
        kind: 'customer.update',
        targetId: created.createdId,
        input: { phone: '050-9999999' },
      }),
    );
    expect(updated.data).toMatchObject({ id: created.createdId });
    const row = await ds.getRepository(CustomerEntity).findOneByOrFail({ id: created.createdId });
    expect(row.phone).toBe('050-9999999');
    expect(row.archivedAt).toBeNull();
  });

  it('מחיקת ספק מקושר מארכבת; מחיקת ספק פנוי מוחקת לצמיתות', async () => {
    // Seeded supplier with products and goods receipts: archive, not delete.
    const linked = await ds.transaction((m) => apply(m, { kind: 'supplier.remove', targetId: supplier.id }));
    expect(linked.data).toMatchObject({ archived: true });
    const archived = await ds.getRepository(SupplierEntity).findOneByOrFail({ id: supplier.id });
    expect(Number(archived.archivedAt)).toBe(NOW);
    await ds.transaction((m) => apply(m, { kind: 'supplier.restore', targetId: supplier.id }));
    // Fresh supplier with no links: permanent delete.
    const free = await ds.transaction((m) =>
      apply(m, { kind: 'supplier.create', input: { name: uniq('ספק פנוי') } }),
    );
    const gone = await ds.transaction((m) =>
      apply(m, { kind: 'supplier.remove', targetId: free.createdId }),
    );
    expect(gone.data).toMatchObject({ archived: false });
    expect(await ds.getRepository(SupplierEntity).existsBy({ id: free.createdId })).toBe(false);
  });

  it('מחיקת לקוח בלי מכירות או תשלומים מוחקת לצמיתות; עם מכירה מארכבת', async () => {
    const customer = await ds.transaction((m) =>
      apply(m, { kind: 'customer.create', input: { name: uniq('לקוח מחיקה') } }),
    );
    customerIds.push(customer.createdId!);
    const sale = await ds.getRepository(SaleEntity).save(
      ds.getRepository(SaleEntity).create({
        userId: OWNER,
        seasonId: season.id,
        customerId: customer.createdId!,
        boxId: box.id,
        mode: SaleMode.OnSpot,
        quantity: 1,
        pickedUp: true,
        createdAt: NOW,
      }),
    );
    saleIds.push(sale.id);
    const removed = await ds.transaction((m) =>
      apply(m, { kind: 'customer.remove', targetId: customer.createdId }),
    );
    expect(removed.data).toMatchObject({ archived: true, linkedSales: 1 });
  });

  it('מוצר כפול באותה זהות אצל אותו ספק נדחה', async () => {
    await expect(
      ds.transaction((m) =>
        apply(m, {
          kind: 'product.create',
          input: {
            seasonId: season.id,
            supplierId: supplier.id,
            name: 'אתרוג',
            species: Species.Etrog,
            grade: Grade.Mehudar,
            basePrice: 100,
          },
        }),
      ),
    ).rejects.toThrow('המוצר כבר קיים אצל הספק הזה');
  });

  it('שינוי מחיר בסיס שומר היסטוריה: מכירות בלי מחיר משלהן ננעלות על המחיר הישן', async () => {
    const customer = await ds.transaction((m) =>
      apply(m, { kind: 'customer.create', input: { name: uniq('לקוח מחיר') } }),
    );
    customerIds.push(customer.createdId!);
    const sale = await ds.getRepository(SaleEntity).save(
      ds.getRepository(SaleEntity).create({
        userId: OWNER,
        seasonId: season.id,
        customerId: customer.createdId!,
        boxId: box.id,
        mode: SaleMode.OnSpot,
        quantity: 1,
        pickedUp: true,
        createdAt: NOW,
      }),
    );
    saleIds.push(sale.id);
    const oldPrice = Number(product.basePrice);
    await ds.transaction((m) =>
      apply(m, { kind: 'product.update', targetId: product.id, input: { basePrice: oldPrice + 10 } }),
    );
    const pinned = await ds.getRepository(SaleEntity).findOneByOrFail({ id: sale.id });
    expect(Number(pinned.overridePrice)).toBeCloseTo(oldPrice, 6);
    // Restore the fixture price for later suites on a reused database.
    await ds.transaction((m) =>
      apply(m, { kind: 'product.update', targetId: product.id, input: { basePrice: oldPrice } }),
    );
  });

  it('מוצר עם קרטונים מארכב במחיקה; שחזור מחזיר אותו', async () => {
    const removed = await ds.transaction((m) => apply(m, { kind: 'product.remove', targetId: product.id }));
    expect(removed.data).toMatchObject({ archived: true });
    await ds.transaction((m) => apply(m, { kind: 'product.restore', targetId: product.id }));
    const row = await ds.getRepository(ProductEntity).findOneByOrFail({ id: product.id });
    expect(row.archivedAt).toBeNull();
  });

  it('פעולות על רשומה של משתמש אחר נכשלות כאילו לא קיימת', async () => {
    const otherSupplier = await ds
      .getRepository(SupplierEntity)
      .findOneByOrFail({ userId: OTHER, name: 'משה כהן - מושב' });
    await expect(
      ds.transaction((m) => apply(m, { kind: 'supplier.remove', targetId: otherSupplier.id })),
    ).rejects.toThrow('הספק לא נמצא');
    await expect(
      ds.transaction((m) =>
        apply(m, {
          kind: 'supplier.update',
          targetId: otherSupplier.id,
          input: { phone: '050-0000000' },
        }),
      ),
    ).rejects.toThrow('הספק לא נמצא');
  });
});
