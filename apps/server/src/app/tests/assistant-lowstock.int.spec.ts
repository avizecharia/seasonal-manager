/**
 * Low-stock aggregate DAL against real PostgreSQL (gated on DATABASE_URL like every int.spec here).
 * Proves with SQL, never mocks:
 * - eligibility: one row per product with at least one box in the season; never-stocked products
 *   are excluded while stocked-then-exhausted products report 0,
 * - available cartons exclude sold (non-draft sale), closed (box."closedAs") and reserved
 *   (active pre-order) boxes; drafts never claim a carton,
 * - cancelling a reservation deletes the sale row (Sale.dal archiveCancelled), so the carton
 *   returns to availability,
 * - the threshold comparison is inclusive (availableBoxes <= alertThreshold, default 0 alerts
 *   only when sold out),
 * - tenant scoping is the actual runtime user (currentUserId inside runAsUser), not a passed id,
 * - a read outside a request context throws instead of leaking rows.
 */
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Client } from 'pg';
import { DataSource } from 'typeorm';
import { buildDataSourceOptions } from '../database/data-source';
import {
  ALL_ENTITIES, BoxEntity, CustomerEntity, GoodsReceiptEntity, ProductCategoryEntity, ProductEntity,
  SaleEntity, SeasonEntity, SupplierEntity, UserEntity,
} from '../entities/entities';
import { BoxClosure, GoodsType, OrderStatus, SaleMode } from '@seasonal-manager/shared-types';
import { runAsUser } from '../Shared/Tenant/Tenant.helpers';
import { AssistantLowStockDal } from '../Assistant/Dal/AssistantLowStock.dal';
import { LowStockRow } from '../Assistant/Helpers/Assistant.lowstock';

const url = process.env['DATABASE_URL'];
const d = url ? describe : describe.skip;

d('AssistantLowStockDal: low-stock aggregate against PostgreSQL', () => {
  const schema = `test_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  let ds: DataSource;
  let dal: AssistantLowStockDal;
  const users: Record<string, number> = {};
  const seasons: Record<string, number> = {};
  let p7boxId: number;
  const day = (isoDay: string) => Date.parse(`${isoDay}T00:00:00Z`);

  beforeAll(async () => {
    const c = new Client({ connectionString: url });
    await c.connect();
    await c.query(`CREATE SCHEMA "${schema}"`);
    await c.end();
    const mod = await Test.createTestingModule({
      imports: [TypeOrmModule.forRoot(buildDataSourceOptions({ ...process.env, DB_SCHEMA: schema })), TypeOrmModule.forFeature(ALL_ENTITIES)],
      providers: [AssistantLowStockDal],
    }).compile();
    ds = mod.get(DataSource);
    dal = mod.get(AssistantLowStockDal);

    // User A: season A plus an empty second season; products cover every availability rule.
    const a = await ds.getRepository(UserEntity).save({ email: 'a@lowstock.test', passwordHash: 'x' });
    users.a = a.id;
    const catA = await ds.getRepository(ProductCategoryEntity).save({ userId: a.id, name: 'קטגוריה א' });
    const seasonA = await ds.getRepository(SeasonEntity).save({ userId: a.id, categoryId: catA.id, year: 2026, name: 'עונה א 2026', startDate: day('2026-09-01'), endDate: day('2026-10-31'), active: true });
    seasons.a1 = seasonA.id;
    const emptySeason = await ds.getRepository(SeasonEntity).save({ userId: a.id, categoryId: catA.id, year: 2025, name: 'עונה א 2025', startDate: day('2025-09-01'), endDate: day('2025-10-31'), active: false });
    seasons.a0 = emptySeason.id;
    const supA = await ds.getRepository(SupplierEntity).save({ userId: a.id, name: 'ספק א' });
    const receipt = await ds.getRepository(GoodsReceiptEntity).save({ userId: a.id, seasonId: seasonA.id, supplierId: supA.id, type: GoodsType.Regular, unitCost: 10, receivedAt: day('2026-09-01') });
    const customer = await ds.getRepository(CustomerEntity).save({ userId: a.id, name: 'לקוח א' });

    const mkProduct = (name: string, alertThreshold: number, extra: Partial<ProductEntity> = {}) =>
      ({ userId: a.id, categoryId: catA.id, supplierId: supA.id, name, basePrice: 50, alertThreshold, ...extra });
    const [p1, p2, p3, p4, p5, p6, p7] = await ds.getRepository(ProductEntity).save([
      mkProduct('מוצר מלא', 0), // 2 boxes, 1 sold -> available 1, above threshold 0
      mkProduct('אתרוג אזל', 0, { species: 'etrog', grade: 'mehudar' }), // 1 box sold -> available 0, low (stocked-then-exhausted)
      mkProduct('לולב סגור', 2, { species: 'lulav' }), // 3 boxes: closed + reserved + free -> available 1, low
      mkProduct('הדס גבול', 1, { species: 'hadas' }), // 2 boxes: reserved + free -> available 1, inclusive low
      mkProduct('ערבה טיוטה', 3, { species: 'aravah' }), // 4 boxes, 1 with draft sale -> available 4, not low
      mkProduct('מוצר ללא מלאי', 5), // no boxes -> never eligible
      mkProduct('מוצר ביטול', 0), // 1 reserved box -> low now, not low after cancellation
    ]);
    const mkBox = (productId: number, itemCount: number, closedAs?: BoxClosure) =>
      ({ userId: a.id, seasonId: seasonA.id, productId, goodsReceiptId: receipt.id, itemCount, closedAs: closedAs ?? null });
    const boxes = await ds.getRepository(BoxEntity).save([
      mkBox(p1.id, 10), mkBox(p1.id, 10),
      mkBox(p2.id, 10),
      mkBox(p3.id, 10, BoxClosure.Spoiled), mkBox(p3.id, 10), mkBox(p3.id, 10),
      mkBox(p4.id, 10), mkBox(p4.id, 10),
      mkBox(p5.id, 10), mkBox(p5.id, 10), mkBox(p5.id, 10), mkBox(p5.id, 10),
      mkBox(p7.id, 10),
    ]);
    const boxOf = (productId: number, n: number) => boxes.filter((b) => b.productId === productId)[n];
    p7boxId = boxOf(p7.id, 0).id;
    const sale = (boxId: number, row: Partial<SaleEntity>) =>
      ({ userId: a.id, seasonId: seasonA.id, customerId: customer.id, boxId, quantity: 10, pickedUp: false, createdAt: Date.parse('2026-09-15T09:00:00Z'), ...row });
    await ds.getRepository(SaleEntity).save([
      sale(boxOf(p1.id, 0).id, { mode: SaleMode.OnSpot, status: OrderStatus.Active }), // p1: one sold
      sale(boxOf(p2.id, 0).id, { mode: SaleMode.OnSpot, status: OrderStatus.Active }), // p2: sold out
      sale(boxOf(p3.id, 1).id, { mode: SaleMode.PreOrder, status: OrderStatus.Active }), // p3: one reserved
      sale(boxOf(p4.id, 0).id, { mode: SaleMode.PreOrder, status: OrderStatus.Active }), // p4: one reserved
      sale(boxOf(p5.id, 0).id, { mode: SaleMode.PreOrder, status: OrderStatus.Draft }), // p5: draft never claims
      sale(p7boxId, { mode: SaleMode.PreOrder, status: OrderStatus.Active }), // p7: reserved, cancelled below
    ]);

    // User B: own season with a sold-out product; must never leak into A's rows.
    const b = await ds.getRepository(UserEntity).save({ email: 'b@lowstock.test', passwordHash: 'x' });
    users.b = b.id;
    const catB = await ds.getRepository(ProductCategoryEntity).save({ userId: b.id, name: 'קטגוריה ב' });
    const seasonB = await ds.getRepository(SeasonEntity).save({ userId: b.id, categoryId: catB.id, year: 2026, name: 'עונה ב 2026', startDate: day('2026-09-01'), endDate: day('2026-10-31'), active: true });
    seasons.b1 = seasonB.id;
    const supB = await ds.getRepository(SupplierEntity).save({ userId: b.id, name: 'ספק ב' });
    const receiptB = await ds.getRepository(GoodsReceiptEntity).save({ userId: b.id, seasonId: seasonB.id, supplierId: supB.id, type: GoodsType.Regular, unitCost: 10, receivedAt: day('2026-09-01') });
    const pB = await ds.getRepository(ProductEntity).save({ userId: b.id, categoryId: catB.id, supplierId: supB.id, name: 'מוצר ב אזל', basePrice: 50, alertThreshold: 0 });
    const boxB = await ds.getRepository(BoxEntity).save({ userId: b.id, seasonId: seasonB.id, productId: pB.id, goodsReceiptId: receiptB.id, itemCount: 10 });
    const customerB = await ds.getRepository(CustomerEntity).save({ userId: b.id, name: 'לקוח ב' });
    await ds.getRepository(SaleEntity).save({ userId: b.id, seasonId: seasonB.id, customerId: customerB.id, boxId: boxB.id, mode: SaleMode.OnSpot, status: OrderStatus.Active, quantity: 10, pickedUp: false, createdAt: Date.parse('2026-09-15T09:00:00Z') });
  }, 60000);

  afterAll(async () => {
    await ds?.destroy();
    const c = new Client({ connectionString: url });
    await c.connect();
    await c.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await c.end();
  });

  const byName = (rows: LowStockRow[]) => new Map(rows.map((r) => [r.productName, r]));

  it('eligible low products only: sold/closed/reserved excluded, threshold inclusive, labels mapped', async () => {
    const rows = await runAsUser(users.a, () => dal.lowStock(seasons.a1));
    const m = byName(rows);
    // Low: sold-out p2 (0 <= 0), p3 (1 <= 2 after closed+reserved excluded), p4 (1 <= 1 inclusive),
    // and p7, whose reservation is cancelled only in the next test.
    expect(m.size).toBe(4);
    expect(m.get('אתרוג אזל')).toMatchObject({ availableBoxes: 0, threshold: 0, speciesLabel: 'אתרוג', gradeLabel: 'מהודר' });
    expect(m.get('מוצר ביטול')).toMatchObject({ availableBoxes: 0, threshold: 0 });
    expect(m.get('לולב סגור')).toMatchObject({ availableBoxes: 1, threshold: 2, speciesLabel: 'לולב' });
    expect(m.get('הדס גבול')).toMatchObject({ availableBoxes: 1, threshold: 1, speciesLabel: 'הדס' });
    // Not low: p1 (1 > 0), p5 (draft claims nothing, 4 > 3). Never eligible: p6 (no boxes).
    expect(m.has('מוצר מלא')).toBe(false);
    expect(m.has('ערבה טיוטה')).toBe(false);
    expect(m.has('מוצר ללא מלאי')).toBe(false);
    // User B's product never leaks into A's rows.
    expect(m.has('מוצר ב אזל')).toBe(false);
  });

  it('cancelled reservation returns the carton to availability', async () => {
    const before = byName(await runAsUser(users.a, () => dal.lowStock(seasons.a1)));
    expect(before.get('מוצר ביטול')).toMatchObject({ availableBoxes: 0, threshold: 0 });
    // Cancellation archives and deletes the sale rows (Sale.dal archiveCancelled).
    await ds.getRepository(SaleEntity).delete({ boxId: p7boxId, userId: users.a });
    const after = byName(await runAsUser(users.a, () => dal.lowStock(seasons.a1)));
    expect(after.has('מוצר ביטול')).toBe(false);
  });

  it('empty own season yields no rows; a foreign season is refused by the ownership check', async () => {
    expect(await runAsUser(users.a, () => dal.lowStock(seasons.a0))).toEqual([]);
    expect(await runAsUser(users.a, () => dal.seasonExists(seasons.b1))).toBe(false);
    expect(await runAsUser(users.a, () => dal.lowStock(seasons.b1))).toEqual([]);
  });

  it('user B reads their own season: sold-out product low at the default threshold', async () => {
    expect(await runAsUser(users.b, () => dal.seasonExists(seasons.b1))).toBe(true);
    const rows = await runAsUser(users.b, () => dal.lowStock(seasons.b1));
    expect(byName(rows).get('מוצר ב אזל')).toMatchObject({ availableBoxes: 0, threshold: 0 });
  });

  it('reads outside a request context throw instead of leaking rows', async () => {
    await expect(dal.lowStock(seasons.a1)).rejects.toThrow();
    await expect(dal.seasonExists(seasons.a1)).rejects.toThrow();
  });
});
