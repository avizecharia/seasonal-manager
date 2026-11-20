import { Client } from 'pg';
import { DataSource } from 'typeorm';
import { GoodsType, SaleMode, boxCost, consignmentOwed, lineAmount } from '@seasonal-manager/shared-types';
import { BOX_COST_SQL, LINE_AMOUNT_SQL, consignmentOwedSql } from '../Shared/Helpers/SaleSql.helpers';
import { buildDataSourceOptions } from '../database/data-source';
import { runAsUser } from '../Shared/Tenant/Tenant.helpers';
import { BoxEntity, CustomerEntity, GoodsReceiptEntity, ProductEntity, SaleEntity, SeasonEntity } from '../entities/entities';
import { seedFixtures } from './fixtures';

const url = process.env['DATABASE_URL'];
const d = url ? describe : describe.skip;
const schema = `migration_${Date.now()}`;

d('שוויון נוסחאות הכסף: SQL מול TS', () => {
  let ds: DataSource;

  beforeAll(async () => {
    const admin = new Client({ connectionString: url });
    await admin.connect();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await admin.end();
    ds = new DataSource(buildDataSourceOptions({ ...process.env, DB_SCHEMA: schema }));
    await ds.initialize();
    await ds.runMigrations();
    await seedFixtures(ds, 1);
  }, 60000);

  afterAll(async () => {
    await ds?.destroy();
    const admin = new Client({ connectionString: url });
    await admin.connect();
    await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
    await admin.end();
  });

  it('LINE_AMOUNT_SQL שווה lineAmount לכל בסיס מחיר, כולל מחיר שלילי', async () => {
    const cases = [
      { basePrice: 12.5, itemCount: 3, overridePrice: null, overrideBoxPrice: null },
      { basePrice: 12.5, itemCount: 3, overridePrice: 10, overrideBoxPrice: null },
      { basePrice: 12.5, itemCount: 2, overridePrice: -1.5, overrideBoxPrice: null },
      { basePrice: 12.5, itemCount: 97, overridePrice: null, overrideBoxPrice: 100 },
      { basePrice: 0.05, itemCount: 1, overridePrice: null, overrideBoxPrice: null },
    ];
    await ds.transaction((m) =>
      runAsUser(1, async () => {
        const receipt = await m.save(GoodsReceiptEntity, { seasonId: 1, supplierId: 1, type: GoodsType.Regular, unitCost: 1, receivedAt: Date.now() });
        const customer = await m.save(CustomerEntity, { name: 'לקוח שוויון' });
        for (const [i, c] of cases.entries()) {
          const product = await m.save(ProductEntity, { categoryId: 1, supplierId: 1, name: `מוצר שוויון ${i}`, basePrice: c.basePrice });
          const box = await m.save(BoxEntity, { seasonId: 1, productId: product.id, goodsReceiptId: receipt.id, itemCount: c.itemCount });
          const sale = await m.save(SaleEntity, {
            seasonId: 1, customerId: customer.id, boxId: box.id, mode: SaleMode.OnSpot,
            quantity: c.itemCount, overridePrice: c.overridePrice, overrideBoxPrice: c.overrideBoxPrice, createdAt: Date.now(),
          });
          const rows = (await m.query(
            `SELECT ${LINE_AMOUNT_SQL} AS amount FROM "sale" sale JOIN "box" box ON box.id = sale."boxId" JOIN "product" product ON product.id = box."productId" WHERE sale.id = $1`,
            [sale.id],
          )) as { amount: string }[];
          expect(Number(rows[0].amount)).toBe(lineAmount({ quantity: c.itemCount, basePrice: c.basePrice, overridePrice: c.overridePrice, overrideBoxPrice: c.overrideBoxPrice }));
        }
      }),
    );
  });

  it('BOX_COST_SQL שווה boxCost לקבלה במחיר יחידה ובמחיר ארגז', async () => {
    await ds.transaction((m) =>
      runAsUser(1, async () => {
        const byUnit = await m.save(GoodsReceiptEntity, { seasonId: 1, supplierId: 1, type: GoodsType.Regular, unitCost: 1.03, receivedAt: Date.now() });
        const byBox = await m.save(GoodsReceiptEntity, { seasonId: 1, supplierId: 1, type: GoodsType.Regular, boxPrice: 100, receivedAt: Date.now() });
        const product = await m.save(ProductEntity, { categoryId: 1, supplierId: 1, name: 'מוצר עלות', basePrice: 10 });
        const boxes = await m.save(BoxEntity, [
          { seasonId: 1, productId: product.id, goodsReceiptId: byUnit.id, itemCount: 97 },
          { seasonId: 1, productId: product.id, goodsReceiptId: byBox.id, itemCount: 97 },
        ]);
        for (const box of boxes) {
          const receipt = box.goodsReceiptId === byUnit.id ? byUnit : byBox;
          const rows = (await m.query(
            `SELECT ${BOX_COST_SQL} AS cost FROM "box" box JOIN "goods_receipt" receipt ON receipt.id = box."goodsReceiptId" WHERE box.id = $1`,
            [box.id],
          )) as { cost: string }[];
          expect(Number(rows[0].cost)).toBe(boxCost({ itemCount: box.itemCount, unitCost: receipt.unitCost, boxPrice: receipt.boxPrice }));
        }
      }),
    );
  });

  it('consignmentOwedSql שווה consignmentOwed לכל שורה, כולל גבולות חצי אגורה', async () => {
    const cases = [
      { amount: 100, percent: 25 },
      { amount: 0.05, percent: 10 },
      { amount: -0.05, percent: 10 },
      { amount: 99.91, percent: 33.33 },
      { amount: 37.5, percent: 12.5 },
    ];
    await ds.transaction((m) =>
      runAsUser(1, async () => {
        const product = await m.save(ProductEntity, { categoryId: 1, supplierId: 1, name: 'מוצר קונסיגנציה', basePrice: 10 });
        const customer = await m.save(CustomerEntity, { name: 'לקוח קונסיגנציה' });
        for (const [i, c] of cases.entries()) {
          const receipt = await m.save(GoodsReceiptEntity, { seasonId: 1, supplierId: 1, type: GoodsType.Consignment, consignmentPercent: c.percent, receivedAt: Date.now() });
          const box = await m.save(BoxEntity, { seasonId: 1, productId: product.id, goodsReceiptId: receipt.id, itemCount: 1 });
          const sale = await m.save(SaleEntity, {
            seasonId: 1, customerId: customer.id, boxId: box.id, mode: SaleMode.OnSpot,
            quantity: 1, overrideBoxPrice: c.amount, createdAt: Date.now(),
          });
          const rows = (await m.query(
            `SELECT ${consignmentOwedSql(LINE_AMOUNT_SQL)} AS owed FROM "sale" sale JOIN "box" box ON box.id = sale."boxId" JOIN "product" product ON product.id = box."productId" JOIN "goods_receipt" receipt ON receipt.id = box."goodsReceiptId" WHERE sale.id = $1`,
            [sale.id],
          )) as { owed: string }[];
          expect(Number(rows[0].owed)).toBe(consignmentOwed(c.amount, c.percent));
        }
      }),
    );
  });

  it('עוגן ידני מדויק: ציפיות 100/97 מחושבות ביד, לא דרך העזרים', async () => {
    // Independent oracle: every expectation below is a hand-computed literal, so the
    // canonical helpers themselves are anchored, not only SQL<->TS agreement.
    await ds.transaction((m) =>
      runAsUser(1, async () => {
        const customer = await m.save(CustomerEntity, { name: 'לקוח עוגן' });
        const product = await m.save(ProductEntity, { categoryId: 1, supplierId: 1, name: 'מוצר עוגן', basePrice: 1 });
        const receipt = await m.save(GoodsReceiptEntity, { seasonId: 1, supplierId: 1, type: GoodsType.Regular, unitCost: 1, receivedAt: Date.now() });
        const box97 = await m.save(BoxEntity, { seasonId: 1, productId: product.id, goodsReceiptId: receipt.id, itemCount: 97 });
        const lineQ = `SELECT ${LINE_AMOUNT_SQL} AS amount FROM "sale" sale JOIN "box" box ON box.id = sale."boxId" JOIN "product" product ON product.id = box."productId" WHERE sale.id = $1`;
        // Hand: 97 units x 1.00 = 97.00.
        const s1 = await m.save(SaleEntity, { seasonId: 1, customerId: customer.id, boxId: box97.id, mode: SaleMode.OnSpot, quantity: 97, createdAt: Date.now() });
        // Hand: per-box exact 100 covers the whole 97-unit line -> 100.00, never 97 x 1.00.
        const s2 = await m.save(SaleEntity, { seasonId: 1, customerId: customer.id, boxId: box97.id, mode: SaleMode.OnSpot, quantity: 97, overrideBoxPrice: 100, createdAt: Date.now() });
        expect(Number(((await m.query(lineQ, [s1.id])) as { amount: string }[])[0].amount)).toBe(97);
        expect(Number(((await m.query(lineQ, [s2.id])) as { amount: string }[])[0].amount)).toBe(100);
        // Hand: receipt boxPrice 100 covers the whole 97-item box -> 100.00, never 97 x unitCost.
        const boxPriceReceipt = await m.save(GoodsReceiptEntity, { seasonId: 1, supplierId: 1, type: GoodsType.Regular, boxPrice: 100, receivedAt: Date.now() });
        const pricedBox = await m.save(BoxEntity, { seasonId: 1, productId: product.id, goodsReceiptId: boxPriceReceipt.id, itemCount: 97 });
        const costRows = (await m.query(`SELECT ${BOX_COST_SQL} AS cost FROM "box" box JOIN "goods_receipt" receipt ON receipt.id = box."goodsReceiptId" WHERE box.id = $1`, [pricedBox.id])) as { cost: string }[];
        expect(Number(costRows[0].cost)).toBe(100);
        // Hand: consignment 97% of a 100.00 line = 97.00 exactly.
        const consReceipt = await m.save(GoodsReceiptEntity, { seasonId: 1, supplierId: 1, type: GoodsType.Consignment, consignmentPercent: 97, receivedAt: Date.now() });
        const consBox = await m.save(BoxEntity, { seasonId: 1, productId: product.id, goodsReceiptId: consReceipt.id, itemCount: 97 });
        const s3 = await m.save(SaleEntity, { seasonId: 1, customerId: customer.id, boxId: consBox.id, mode: SaleMode.OnSpot, quantity: 97, overrideBoxPrice: 100, createdAt: Date.now() });
        const owedRows = (await m.query(`SELECT ${consignmentOwedSql(LINE_AMOUNT_SQL)} AS owed FROM "sale" sale JOIN "box" box ON box.id = sale."boxId" JOIN "product" product ON product.id = box."productId" JOIN "goods_receipt" receipt ON receipt.id = box."goodsReceiptId" WHERE sale.id = $1`, [s3.id])) as { owed: string }[];
        expect(Number(owedRows[0].owed)).toBe(97);
      }),
    );
  });
});
