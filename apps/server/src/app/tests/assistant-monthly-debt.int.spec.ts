/**
 * Monthly-sales DAL against real PostgreSQL (gated on DATABASE_URL like every int.spec here).
 * Proves with SQL, never mocks:
 * - month grouping is Asia/Jerusalem wall time (a UTC-late-September sale lands in October),
 * - single-month filtering compares the truncated wall month, not a raw createdAt range,
 * - the amount is the shared LINE_AMOUNT_SQL semantics (per-box exact override wins, otherwise
 *   quantity x the effective unit price), with expectations computed by the canonical TS lineAmount,
 * - one multi-product transaction counts once, drafts are excluded,
 * - tenant scoping is the actual runtime user (currentUserId inside runAsUser), not a passed id,
 * - a read outside a request context throws instead of leaking rows.
 * Money parity note: fixtures are agorot-exact and compared with toBeCloseTo(..., 8). No rounding
 * policy is pinned here; when the canonical money contract lands, only the expected-value basis
 * changes (box-cost rework flows through LINE_AMOUNT_SQL untouched).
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
import { GoodsType, SaleMode, lineAmount } from '@seasonal-manager/shared-types';
import { runAsUser } from '../Shared/Tenant/Tenant.helpers';
import { AssistantMonthlyDal } from '../Assistant/Dal/AssistantMonthly.dal';
import { monthAnchorOf } from '../Assistant/Helpers/Assistant.monthly';

const url = process.env['DATABASE_URL'];
const d = url ? describe : describe.skip;

d('AssistantMonthlyDal: monthly sales against PostgreSQL', () => {
  const schema = `test_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  let ds: DataSource;
  let dal: AssistantMonthlyDal;
  const users: Record<string, number> = {};
  const seasons: Record<string, number> = {};
  const day = (isoDay: string) => Date.parse(`${isoDay}T00:00:00Z`);

  // Expectations are computed by the canonical TS money function, never re-derived: the SQL
  // under test is the twin of lineAmount (locked by money-parity.int.spec), so this suite only
  // proves grouping, filtering, counting and tenancy.
  const SEPTEMBER_LINES = [
    lineAmount({ quantity: 1, basePrice: 70.5 }),
    lineAmount({ quantity: 2, basePrice: 33.33 }),
    lineAmount({ quantity: 1, basePrice: 70.5, overridePrice: 100 }),
    lineAmount({ quantity: 5, basePrice: 33.33, overrideBoxPrice: 150 }), // per-box exact: 150, never 5 x 33.33
  ];
  const OCTOBER_LINES = [lineAmount({ quantity: 1, basePrice: 70.5, overridePrice: 200 }), lineAmount({ quantity: 1, basePrice: 33.33 })];
  const SEPTEMBER_REVENUE = SEPTEMBER_LINES.reduce((sum, v) => sum + v, 0);
  const OCTOBER_REVENUE = OCTOBER_LINES.reduce((sum, v) => sum + v, 0);

  beforeAll(async () => {
    const c = new Client({ connectionString: url });
    await c.connect();
    await c.query(`CREATE SCHEMA "${schema}"`);
    await c.end();
    const mod = await Test.createTestingModule({
      imports: [TypeOrmModule.forRoot(buildDataSourceOptions({ ...process.env, DB_SCHEMA: schema })), TypeOrmModule.forFeature(ALL_ENTITIES)],
      providers: [AssistantMonthlyDal],
    }).compile();
    ds = mod.get(DataSource);
    dal = mod.get(AssistantMonthlyDal);

    // User A: one season (Sep-Oct 2026 wall), two products, five active sales + one draft.
    const a = await ds.getRepository(UserEntity).save({ email: 'a@example.test', passwordHash: 'x' });
    users.a = a.id;
    const catA = await ds.getRepository(ProductCategoryEntity).save({ userId: a.id, name: 'קטגוריה א' });
    const seasonA = await ds.getRepository(SeasonEntity).save({ userId: a.id, categoryId: catA.id, year: 2026, name: 'עונה א 2026', startDate: day('2026-09-01'), endDate: day('2026-10-31'), active: true });
    seasons.a1 = seasonA.id;
    const supA = await ds.getRepository(SupplierEntity).save({ userId: a.id, name: 'ספק א' });
    const [p1, p2] = await ds.getRepository(ProductEntity).save([
      { userId: a.id, categoryId: catA.id, supplierId: supA.id, name: 'מוצר א1', basePrice: 70.5 },
      { userId: a.id, categoryId: catA.id, supplierId: supA.id, name: 'מוצר א2', basePrice: 33.33 },
    ]);
    const receipt = await ds.getRepository(GoodsReceiptEntity).save({ userId: a.id, seasonId: seasonA.id, supplierId: supA.id, type: GoodsType.Regular, unitCost: 10, receivedAt: day('2026-09-01') });
    const [b1, b2, b2whole] = await ds.getRepository(BoxEntity).save([
      { userId: a.id, seasonId: seasonA.id, productId: p1.id, goodsReceiptId: receipt.id, itemCount: 10 },
      { userId: a.id, seasonId: seasonA.id, productId: p2.id, goodsReceiptId: receipt.id, itemCount: 10 },
      // Whole-box invariant: a real sale's quantity is always its box's itemCount.
      { userId: a.id, seasonId: seasonA.id, productId: p2.id, goodsReceiptId: receipt.id, itemCount: 5 },
    ]);
    const customer = await ds.getRepository(CustomerEntity).save({ userId: a.id, name: 'לקוח א' });
    const sale = (row: Partial<SaleEntity>) => ({ userId: a.id, seasonId: seasonA.id, customerId: customer.id, mode: SaleMode.OnSpot, status: 'active', quantity: 1, pickedUp: false, ...row });
    const TX1 = '11111111-1111-4111-8111-111111111111';
    await ds.getRepository(SaleEntity).save([
      // tx1: two lines, one transaction -> counted once; September wall.
      sale({ transactionId: TX1, boxId: b1.id, createdAt: Date.parse('2026-09-15T09:00:00Z') }), // 70.5
      sale({ transactionId: TX1, boxId: b2.id, quantity: 2, createdAt: Date.parse('2026-09-15T09:00:00Z') }), // 2 * 33.33
      // tx2: overridePrice wins over basePrice; 23:30 IDT is still September.
      sale({ boxId: b1.id, overridePrice: 100, createdAt: Date.parse('2026-09-30T20:30:00Z') }), // 100
      // tx5: per-box exact override covers the whole line (150 for the 5-carton box, never 5 x 33.33);
      // quantity equals the box's itemCount, matching the whole-box sale invariant.
      sale({ boxId: b2whole.id, quantity: 5, overrideBoxPrice: 150, createdAt: Date.parse('2026-09-17T09:00:00Z') }), // 150
      // tx3: 00:30 IDT on Oct 1 (21:30 UTC Sep 30) -> October wall, never September.
      sale({ boxId: b1.id, overridePrice: 200, createdAt: Date.parse('2026-09-30T21:30:00Z') }), // 200
      // tx4: plain October.
      sale({ boxId: b2.id, createdAt: Date.parse('2026-10-20T12:00:00Z') }), // 33.33
      // Draft in September: excluded.
      sale({ boxId: b1.id, overridePrice: 999, status: 'draft', createdAt: Date.parse('2026-09-16T09:00:00Z') }),
    ]);

    // User B: same month, same-shaped data, same price - must never leak into A's rows.
    const b = await ds.getRepository(UserEntity).save({ email: 'b@example.test', passwordHash: 'x' });
    users.b = b.id;
    const catB = await ds.getRepository(ProductCategoryEntity).save({ userId: b.id, name: 'קטגוריה ב' });
    const seasonB = await ds.getRepository(SeasonEntity).save({ userId: b.id, categoryId: catB.id, year: 2026, name: 'עונה ב 2026', startDate: day('2026-09-01'), endDate: day('2026-10-31'), active: true });
    seasons.b1 = seasonB.id;
    const supB = await ds.getRepository(SupplierEntity).save({ userId: b.id, name: 'ספק ב' });
    const p3 = await ds.getRepository(ProductEntity).save({ userId: b.id, categoryId: catB.id, supplierId: supB.id, name: 'מוצר ב1', basePrice: 70.5 });
    const receiptB = await ds.getRepository(GoodsReceiptEntity).save({ userId: b.id, seasonId: seasonB.id, supplierId: supB.id, type: GoodsType.Regular, unitCost: 10, receivedAt: day('2026-09-01') });
    const b3 = await ds.getRepository(BoxEntity).save({ userId: b.id, seasonId: seasonB.id, productId: p3.id, goodsReceiptId: receiptB.id, itemCount: 10 });
    const customerB = await ds.getRepository(CustomerEntity).save({ userId: b.id, name: 'לקוח ב' });
    await ds.getRepository(SaleEntity).save({ userId: b.id, seasonId: seasonB.id, customerId: customerB.id, boxId: b3.id, mode: SaleMode.OnSpot, status: 'active', quantity: 1, pickedUp: false, createdAt: Date.parse('2026-09-10T09:00:00Z') });
  }, 60000);

  afterAll(async () => {
    if (ds) {
      await ds.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      await ds.destroy();
    }
  });

  it('groups by the Israel wall month and sums with the shared line-amount formula', async () => {
    const rows = await runAsUser(users.a, () => dal.monthlySales(seasons.a1, null));
    expect(rows.map((r) => r.monthAnchor)).toEqual([monthAnchorOf(2026, 9), monthAnchorOf(2026, 10)]);
    expect(rows[0].revenue).toBeCloseTo(SEPTEMBER_REVENUE, 8);
    expect(rows[0].transactions).toBe(3); // tx1 (two lines) + tx2 + tx5
    expect(rows[1].revenue).toBeCloseTo(OCTOBER_REVENUE, 8);
    expect(rows[1].transactions).toBe(2); // tx3 + tx4
  });

  it('single-month filter selects the wall month, not a raw createdAt range', async () => {
    const sep = await runAsUser(users.a, () => dal.monthlySales(seasons.a1, { m: 9, y: 2026 }));
    expect(sep).toHaveLength(1);
    expect(sep[0].monthAnchor).toBe(monthAnchorOf(2026, 9));
    expect(sep[0].revenue).toBeCloseTo(SEPTEMBER_REVENUE, 8);
    expect(sep[0].transactions).toBe(3);
    const oct = await runAsUser(users.a, () => dal.monthlySales(seasons.a1, { m: 10, y: 2026 }));
    expect(oct).toHaveLength(1);
    expect(oct[0].revenue).toBeCloseTo(OCTOBER_REVENUE, 8);
    const nov = await runAsUser(users.a, () => dal.monthlySales(seasons.a1, { m: 11, y: 2026 }));
    expect(nov).toEqual([]);
  });

  it('drafts never enter the sums', async () => {
    // 999 draft overridePrice would be obvious if it leaked into September.
    const sep = await runAsUser(users.a, () => dal.monthlySales(seasons.a1, { m: 9, y: 2026 }));
    expect(sep[0].revenue).toBeCloseTo(SEPTEMBER_REVENUE, 8);
  });

  it('tenant scope is the runtime user: another user\'s season is invisible and never counted', async () => {
    expect(await runAsUser(users.b, () => dal.seasonExists(seasons.a1))).toBe(false);
    expect(await runAsUser(users.a, () => dal.seasonExists(seasons.a1))).toBe(true);
    // B's own season shows only B's sale; A's identical-price rows never leak in.
    const rowsB = await runAsUser(users.b, () => dal.monthlySales(seasons.b1, null));
    expect(rowsB).toHaveLength(1);
    expect(rowsB[0].revenue).toBeCloseTo(70.5, 8);
    expect(rowsB[0].transactions).toBe(1);
    // Even when B queries A's season id directly, the user filter binds first.
    const cross = await runAsUser(users.b, () => dal.monthlySales(seasons.a1, null));
    expect(cross).toEqual([]);
  });

  it('a read outside a request context throws instead of reading across tenants', async () => {
    await expect(dal.monthlySales(seasons.a1, null)).rejects.toThrow();
    await expect(dal.seasonExists(seasons.a1)).rejects.toThrow();
  });
});
