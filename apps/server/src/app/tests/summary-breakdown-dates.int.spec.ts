/**
 * Parallel business/report lane - independent additive coverage, no changes to frozen sources.
 *
 * 1. Summary breakdown day anchors: every calendar-day anchor the server emits must be the
 *    UTC-midnight anchor of the Asia/Jerusalem business day (BusinessDate.helpers convention),
 *    so a sale made at 00:30 Israel time shows under its own day, and a sale and a goods
 *    receipt recorded at the same instant never display different days.
 * 2. Save-read consistency: the breakdown rows must reconcile with the summary totals that
 *    were computed from the same stored data.
 * 3. Partner account: a legacy payment with no season shows under an explicit unassigned row
 *    and still counts in the all-seasons balance.
 */
import { Client } from 'pg';
import { DataSource } from 'typeorm';
import { PaymentDirection, PaymentMethod, SaleMode } from '@seasonal-manager/shared-types';
import { buildDataSourceOptions } from '../database/data-source';
import { runAsUser } from '../Shared/Tenant/Tenant.helpers';
import { israelDayAnchor } from '../Shared/Helpers/BusinessDate.helpers';
import {
  BoxEntity,
  CustomerEntity,
  ExpenseEntity,
  GoodsReceiptEntity,
  PaymentEntity,
  ProductEntity,
  SaleEntity,
  SeasonEntity,
} from '../entities/entities';
import { SummaryDal } from '../Summary/Dal/Summary.dal';
import { SummaryService } from '../Summary/Service/Summary.servise';
import { PaymentDal } from '../Payment/Dal/Payment.dal';
import { PaymentService } from '../Payment/Service/Payment.servise';
import { SupplierEntity } from '../entities/entities';
import { seedFixtures } from './fixtures';

const url = process.env['DATABASE_URL'];
const d = url ? describe : describe.skip;
const schema = `breakdown_lane_${Date.now()}`;

// 2026-09-10 00:30 IDT (UTC+3): the Israel business day is already the 10th, UTC is still the 9th.
const EARLY_MORNING = Date.parse('2026-09-09T21:30:00Z');
const MIDDAY = Date.parse('2026-09-10T09:00:00Z'); // 12:00 IDT - both anchor schemes agree here.
// 2026-02-20 00:30 IST (UTC+2, winter): same boundary under winter time.
const WINTER_EARLY = Date.parse('2026-02-19T22:30:00Z');

d('פירוט סיכום העונה: עוגני ימים ועקביות כנגד הסיכום', () => {
  let ds: DataSource;
  let summary: SummaryService;
  let payments: PaymentService;
  let customerId: number;
  let boxId: number;

  beforeAll(async () => {
    const admin = new Client({ connectionString: url });
    await admin.connect();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await admin.end();
    ds = new DataSource(buildDataSourceOptions({ ...process.env, DB_SCHEMA: schema }));
    await ds.initialize();
    await ds.runMigrations();
    await seedFixtures(ds, 1);
    summary = new SummaryService(
      new SummaryDal(ds.getRepository(SaleEntity), ds.getRepository(BoxEntity), ds.getRepository(ExpenseEntity), ds.getRepository(SeasonEntity)),
    );
    payments = new PaymentService(
      new PaymentDal(ds.getRepository(PaymentEntity), ds.getRepository(CustomerEntity), ds.getRepository(SupplierEntity)),
    );
    await ds.transaction((m) =>
      runAsUser(1, async () => {
        const customer = await m.save(CustomerEntity, { name: 'לקוח עוגנים' });
        customerId = customer.id;
        const product = await m.findOneByOrFail(ProductEntity, { name: 'אתרוג' });
        const receipt = await m.save(GoodsReceiptEntity, { seasonId: 1, supplierId: product.supplierId, type: 'regular' as never, unitCost: 10, receivedAt: EARLY_MORNING });
        const box = await m.save(BoxEntity, { seasonId: 1, productId: product.id, goodsReceiptId: receipt.id, itemCount: 5 });
        boxId = box.id;
        await m.save(SaleEntity, { seasonId: 1, customerId, boxId: box.id, mode: SaleMode.OnSpot, status: 'active', quantity: 5, createdAt: EARLY_MORNING });
        await m.save(SaleEntity, { seasonId: 1, customerId, boxId: box.id, mode: SaleMode.OnSpot, status: 'active', quantity: 1, createdAt: MIDDAY });
      }),
    );
  }, 60000);

  afterAll(async () => {
    await ds?.destroy();
    const admin = new Client({ connectionString: url });
    await admin.connect();
    await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
    await admin.end();
  });

  const breakdown = () => runAsUser(1, () => summary.breakdown(1));

  it('מכירה אחרי חצות בישראל מוצגת ביום העסקים שלה, לא ביום UTC הקודם', async () => {
    const b = await breakdown();
    const early = b.sales.filter((s) => s.quantity === 5);
    expect(early).toHaveLength(1);
    expect(early[0].date).toBe(israelDayAnchor(EARLY_MORNING));
  });

  it('מכירה וקבלת סחורה באותו רגע מוצגות באותו יום', async () => {
    const b = await breakdown();
    const sale = b.sales.find((s) => s.quantity === 5);
    const goods = b.goods.filter((g) => g.unitCost === 10);
    expect(goods).toHaveLength(1);
    expect(sale?.date).toBe(goods[0].date);
  });

  it('בקר: מכירה באמצע היום מעוגנת נכון (בקרה - תקין גם היום)', async () => {
    const b = await breakdown();
    const midday = b.sales.find((s) => s.quantity === 1);
    expect(midday?.date).toBe(israelDayAnchor(MIDDAY));
  });

  it('שורות הפירוט מסתדרות עם סכומי הסיכון שנשמרו: מכירות, סחורה, קלקול והוצאות', async () => {
    const [s, b] = await runAsUser(1, async () => [await summary.get(1), await summary.breakdown(1)]);
    const sum = (rows: { amount: number }[]) => Math.round(rows.reduce((n, r) => n + r.amount, 0) * 100) / 100;
    expect(sum(b.sales)).toBeCloseTo(s.revenue, 1);
    expect(sum(b.goods)).toBeCloseTo(s.goodsCost, 1);
    expect(sum(b.spoilage)).toBeCloseTo(s.spoilageLoss, 1);
    expect(sum(b.expenses)).toBeCloseTo(s.expenses, 1);
  });

  it('חורף (UTC+2): מכירה אחרי חצות בישראל מוצגת ביום העסקים שלה', async () => {
    await ds.transaction((m) =>
      runAsUser(1, async () => {
        const box = await m.findOneByOrFail(BoxEntity, { seasonId: 2 });
        await m.save(SaleEntity, { seasonId: 2, customerId, boxId: box.id, mode: SaleMode.OnSpot, status: 'active', quantity: 1, createdAt: WINTER_EARLY });
      }),
    );
    const b = await runAsUser(1, () => summary.breakdown(2));
    expect(b.sales).toHaveLength(1);
    expect(b.sales[0].date).toBe(israelDayAnchor(WINTER_EARLY));
  });

  it('גבול יום מדויק: 23:59:59.999 נשאר ביום, 00:00:00.000 עובר ליום הבא (קיץ), וגם בימי מעבר שעון', async () => {
    const cases = [
      { q: 7, at: Date.parse('2026-09-09T20:59:59.999Z'), day: '2026-09-09' },
      { q: 8, at: Date.parse('2026-09-09T21:00:00.000Z'), day: '2026-09-10' },
      { q: 9, at: Date.parse('2026-03-27T20:59:59.999Z'), day: '2026-03-27' }, // end of the 23 hour spring-forward day
      { q: 11, at: Date.parse('2026-10-25T22:00:00.000Z'), day: '2026-10-26' }, // first instant after the 25 hour fall-back day
    ];
    await ds.transaction((m) =>
      runAsUser(1, async () => {
        for (const c of cases) await m.save(SaleEntity, { seasonId: 1, customerId, boxId, mode: SaleMode.OnSpot, status: 'active', quantity: c.q, createdAt: c.at });
      }),
    );
    const b = await breakdown();
    for (const c of cases) {
      const row = b.sales.find((x) => x.quantity === c.q);
      expect(row?.date).toBe(Date.parse(`${c.day}T00:00:00Z`));
      expect(row?.date).toBe(israelDayAnchor(c.at));
    }
    const [s, b2] = await runAsUser(1, async () => [await summary.get(1), await summary.breakdown(1)]);
    expect(Math.round(b2.sales.reduce((n, r) => n + r.amount, 0) * 100) / 100).toBeCloseTo(s.revenue, 1);
  });

  it('הזמנת קונסיגנציה פעילה נספרת בהכנסות ובחוב לספק כבר מהפעלה; טיוטה לא נספרת', async () => {
    // Pins the 2026-11-16 reviewed clarification (active orders count from activation),
    // which superseded the 11-12 design note. Behavior unchanged; this is a regression pin.
    const before = await runAsUser(1, () => summary.get(1));
    await ds.transaction((m) =>
      runAsUser(1, async () => {
        const box = await m
          .getRepository(BoxEntity)
          .createQueryBuilder('box')
          .innerJoin('box.goodsReceipt', 'receipt')
          .innerJoin('box.product', 'product')
          .where('box."seasonId" = 1 AND receipt.type = :t AND receipt."consignmentPercent" = 25 AND product.name = :n', { t: 'consignment', n: 'לולב' })
          .getOneOrFail();
        // Active, unpicked pre-order: counts in revenue and consignment debt.
        await m.save(SaleEntity, { seasonId: 1, customerId, boxId: box.id, mode: SaleMode.PreOrder, status: 'active', pickedUp: false, quantity: 3, createdAt: MIDDAY });
        // Draft pre-order: never counted.
        await m.save(SaleEntity, { seasonId: 1, customerId, boxId: box.id, mode: SaleMode.PreOrder, status: 'draft', pickedUp: false, quantity: 7, createdAt: MIDDAY });
      }),
    );
    const after = await runAsUser(1, () => summary.get(1));
    expect(after.revenue - before.revenue).toBeCloseTo(3 * 45, 2); // לולב, מחיר בסיס 45
    expect(after.consignmentOwed - before.consignmentOwed).toBeCloseTo(33.75, 2); // 25% מ-135
  });

  it('תשלום לקוח מעבר לחוב מתקבל ונשמר כיתרת זכאי (יתרה שלילית)', async () => {
    let creditCustomerId = 0;
    let basePrice = 0;
    await ds.transaction((m) =>
      runAsUser(1, async () => {
        const customer = await m.save(CustomerEntity, { name: 'לקוח זכאי' });
        creditCustomerId = customer.id;
        const product = await m.findOneByOrFail(ProductEntity, { name: 'אתרוג' });
        basePrice = product.basePrice;
        const receipt = await m.save(GoodsReceiptEntity, { seasonId: 1, supplierId: product.supplierId, type: 'regular' as never, unitCost: 10, receivedAt: MIDDAY });
        const box = await m.save(BoxEntity, { seasonId: 1, productId: product.id, goodsReceiptId: receipt.id, itemCount: 2 });
        await m.save(SaleEntity, { seasonId: 1, customerId: customer.id, boxId: box.id, mode: SaleMode.OnSpot, status: 'active', quantity: 1, createdAt: MIDDAY });
        await m.save(PaymentEntity, { seasonId: 1, direction: PaymentDirection.FromCustomer, method: PaymentMethod.Cash, customerId: customer.id, amount: 9999, paidAt: MIDDAY });
      }),
    );
    // Debt is one unit at the product base price; the overpayment must survive as credit, not be rejected or capped.
    const account = await runAsUser(1, () => payments.account(creditCustomerId, false));
    expect(account.balance).toBeLessThan(0);
    expect(account.balance).toBeCloseTo(basePrice - 9999, 2);
  });

  it('תשלום מדור קודם בלי שיוך לעונה מוצג בשורה נפרדת ונספר ביתרה הכוללת', async () => {
    await ds.transaction((m) =>
      runAsUser(1, async () => {
        await m.save(PaymentEntity, {
          seasonId: null,
          direction: PaymentDirection.FromCustomer,
          method: PaymentMethod.Cash,
          customerId,
          amount: 17.5,
          paidAt: MIDDAY,
        });
      }),
    );
    const account = await runAsUser(1, () => payments.account(customerId, false));
    const unassigned = account.seasons.find((s) => s.seasonId === null);
    expect(unassigned?.seasonName).toBe('ללא שיוך לעונה');
    expect(unassigned?.paid).toBeCloseTo(17.5, 2);
    expect(account.balance).toBeCloseTo(account.seasons.reduce((n, s) => n + s.balance, 0), 2);
  });
});
