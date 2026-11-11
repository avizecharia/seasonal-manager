import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Client } from 'pg';
import { DataSource } from 'typeorm';
import { buildDataSourceOptions } from '../database/data-source';
import { SeedService } from '../database/seed.service';
import { ALL_ENTITIES } from '../entities/entities';
import { GoodsReceiptController } from '../GoodsReceipt/Control/GoodsReceipt.controll';
import { GoodsReceiptDal } from '../GoodsReceipt/Dal/GoodsReceipt.dal';
import { GoodsReceiptService } from '../GoodsReceipt/Service/GoodsReceipt.servise';
import { InventoryController } from '../Inventory/Control/Inventory.controll';
import { InventoryDal } from '../Inventory/Dal/Inventory.dal';
import { InventoryService } from '../Inventory/Service/Inventory.servise';
import { ProductController } from '../Product/Control/Product.controll';
import { ProductDal } from '../Product/Dal/Product.dal';
import { ProductService } from '../Product/Service/Product.servise';
import { SeasonController } from '../Season/Control/Season.controll';
import { SeasonDal } from '../Season/Dal/Season.dal';
import { SeasonService } from '../Season/Service/Season.servise';
import { SupplierController } from '../Supplier/Control/Supplier.controll';
import { SupplierDal } from '../Supplier/Dal/Supplier.dal';
import { SupplierService } from '../Supplier/Service/Supplier.servise';

const url = process.env['DATABASE_URL'];
const d = url ? describe : describe.skip;

d('API מול PostgreSQL', () => {
  const schema = `test_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  let app: INestApplication;
  let base: string;

  const post = (body: unknown) =>
    fetch(`${base}/goods-receipts`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const inventory = async (seasonId: number) => (await fetch(`${base}/inventory?seasonId=${seasonId}`)).json();

  beforeAll(async () => {
    const c = new Client({ connectionString: url });
    await c.connect();
    await c.query(`CREATE SCHEMA "${schema}"`);
    await c.end();
    const mod = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRoot(buildDataSourceOptions({ ...process.env, DB_SCHEMA: schema })),
        TypeOrmModule.forFeature(ALL_ENTITIES),
      ],
      controllers: [SeasonController, SupplierController, ProductController, InventoryController, GoodsReceiptController],
      providers: [
        SeasonService, SeasonDal, SupplierService, SupplierDal, ProductService, ProductDal,
        InventoryService, InventoryDal, GoodsReceiptService, GoodsReceiptDal, SeedService,
      ],
    }).compile();
    app = mod.createNestApplication();
    await app.init();
    await mod.get(SeedService).seed();
    await app.listen(0);
    base = await app.getUrl();
  }, 60000);

  afterAll(async () => {
    await app?.get(DataSource).destroy();
    await app?.close();
    const c = new Client({ connectionString: url });
    await c.connect();
    await c.query(`DROP SCHEMA "${schema}" CASCADE`);
    await c.end();
  });

  it('seed + מלאי אמיתי מהמסד', async () => {
    expect((await inventory(1)).length).toBe(6);
    expect((await inventory(2)).map((r: { productName: string }) => r.productName)).toEqual(['מצה שמורה', 'מצה מכונה']);
  });

  it('seed רץ פעם אחת בלבד', async () => {
    expect(await app.get(SeedService).seed()).toBe(false);
    expect((await inventory(1)).length).toBe(6);
  });

  it('קבלה רגילה יוצרת קרטונים ומופיעה במלאי', async () => {
    const res = await post({
      seasonId: 1, supplierId: 1, type: 'regular', unitCost: 75, receivedAt: '2026-09-20',
      lines: [{ productId: 3, boxCount: 3, itemsPerBox: 25 }],
    });
    expect(res.status).toBe(201);
    expect((await res.json()).boxesCreated).toBe(3);
    const rows = await inventory(1);
    expect(rows.length).toBe(9);
    expect(rows.filter((r: { itemCount: number; goodsType: string }) => r.itemCount === 25 && r.goodsType === 'regular').length).toBe(3);
  });

  it('קונסיגנציה נשמרת עם אחוז ומסומנת במלאי', async () => {
    const res = await post({
      seasonId: 2, supplierId: 4, type: 'consignment', consignmentPercent: 22.5, receivedAt: '2026-02-25',
      lines: [{ productId: 7, boxCount: 1, itemsPerBox: 60 }],
    });
    expect(res.status).toBe(201);
    const rows = await inventory(2);
    expect(rows.at(-1)).toMatchObject({ productName: 'מצה מכונה', itemCount: 60, goodsType: 'consignment' });
    const ds = app.get(DataSource);
    const [{ consignmentPercent }] = await ds.query(`SELECT "consignmentPercent" FROM goods_receipt ORDER BY id DESC LIMIT 1`);
    expect(Number(consignmentPercent)).toBe(22.5);
  });

  it('מוצר מקטגוריה אחרת נדחה ושום דבר לא נשמר (טרנזקציה)', async () => {
    const before = (await inventory(1)).length;
    const res = await post({
      seasonId: 1, supplierId: 1, type: 'regular', receivedAt: '2026-09-21',
      lines: [{ productId: 1, boxCount: 2, itemsPerBox: 10 }, { productId: 6, boxCount: 1, itemsPerBox: 10 }],
    });
    expect(res.status).toBe(400);
    expect((await inventory(1)).length).toBe(before);
    const [{ count }] = await app.get(DataSource).query(`SELECT count(*)::int AS count FROM goods_receipt WHERE "receivedAt" = '2026-09-21'`);
    expect(count).toBe(0);
  });

  it('עונה, ספק או מוצר שלא קיימים: 404', async () => {
    const line = [{ productId: 1, boxCount: 1, itemsPerBox: 1 }];
    expect((await post({ seasonId: 999, supplierId: 1, type: 'regular', receivedAt: '2026-09-21', lines: line })).status).toBe(404);
    expect((await post({ seasonId: 1, supplierId: 999, type: 'regular', receivedAt: '2026-09-21', lines: line })).status).toBe(404);
    expect((await post({ seasonId: 1, supplierId: 1, type: 'regular', receivedAt: '2026-09-21', lines: [{ productId: 999, boxCount: 1, itemsPerBox: 1 }] })).status).toBe(404);
  });

  it.each([
    ['אחוז חסר בקונסיגנציה', { type: 'consignment' }],
    ['SQL injection בסוג', { type: "regular'; DROP TABLE box;--" }],
    ['כמות שלילית', { lines: [{ productId: 1, boxCount: -1, itemsPerBox: 5 }] }],
    ['כמות ענקית', { lines: [{ productId: 1, boxCount: 100000, itemsPerBox: 5 }] }],
    ['תאריך לא חוקי', { receivedAt: '2026-13-45' }],
  ])('קלט לא תקין נדחה עם 400: %s', async (_name, patch) => {
    const res = await post({
      seasonId: 1, supplierId: 1, type: 'regular', receivedAt: '2026-09-22',
      lines: [{ productId: 1, boxCount: 1, itemsPerBox: 5 }], ...patch,
    });
    expect(res.status).toBe(400);
    const body = await res.text();
    expect(body).not.toMatch(/stack|node_modules|QueryFailed/i);
  });

  it('גוף שאינו JSON תקין נדחה', async () => {
    const res = await fetch(`${base}/goods-receipts`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{bad' });
    expect(res.status).toBe(400);
  });

  it('הטבלאות עדיין קיימות אחרי ניסיון ה-injection', async () => {
    expect((await inventory(1)).length).toBeGreaterThan(0);
  });
});
