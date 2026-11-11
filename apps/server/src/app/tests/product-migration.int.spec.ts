import { Client } from 'pg';
import { DataSource } from 'typeorm';
import { ProductBelongsToSupplier1731427200000 } from '../database/1731427200000-ProductBelongsToSupplier';
import { InitialSchema1731340800000 } from '../database/1731340800000-InitialSchema';

const url = process.env['DATABASE_URL'];
const d = url ? describe : describe.skip;
const schema = `migration_${Date.now()}`;

d('מיגרציית "מוצר שייך לספק" על נתונים קיימים', () => {
  let ds: DataSource;

  beforeAll(async () => {
    const admin = new Client({ connectionString: url });
    await admin.connect();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await admin.end();
    ds = new DataSource({ type: 'postgres', url: url as string, migrations: [InitialSchema1731340800000], extra: { options: `-c search_path=${schema}` } });
    await ds.initialize();
    await ds.runMigrations();
  }, 60000);

  afterAll(async () => {
    await ds?.destroy();
    const admin = new Client({ connectionString: url });
    await admin.connect();
    await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
    await admin.end();
  });

  it('מפצל מוצר שנרכש משני ספקים, מצמיד קרטונים לעותק הנכון ומוחק מוצר שאין לו מלאי', async () => {
    await ds.query(`INSERT INTO product_category (name) VALUES ('ק')`);
    await ds.query(`INSERT INTO season ("categoryId", year, name, "startDate", "endDate") VALUES (1, 2026, 'ע', '2026-01-01', '2026-02-01')`);
    await ds.query(`INSERT INTO supplier (name) VALUES ('א'), ('ב')`);
    await ds.query(`INSERT INTO product ("categoryId", name, "basePrice") VALUES (1, 'משותף', 10), (1, 'ללא מלאי', 5)`);
    await ds.query(`INSERT INTO goods_receipt ("seasonId", "supplierId", type, "receivedAt") VALUES (1, 1, 'regular', '2026-01-05'), (1, 2, 'regular', '2026-01-06')`);
    await ds.query(`INSERT INTO box ("seasonId", "productId", "goodsReceiptId", "itemCount") VALUES (1, 1, 1, 5), (1, 1, 2, 7)`);

    await new ProductBelongsToSupplier1731427200000().up(ds.createQueryRunner());

    const products = await ds.query(`SELECT id, name, "supplierId" FROM product ORDER BY id`);
    expect(products.map((p: { name: string }) => p.name)).toEqual(['משותף', 'משותף']);
    expect(products.map((p: { supplierId: number }) => p.supplierId).sort()).toEqual([1, 2]);
    const boxes = await ds.query(`SELECT b."itemCount", p."supplierId" AS product_supplier, gr."supplierId" AS receipt_supplier
      FROM box b JOIN product p ON p.id = b."productId" JOIN goods_receipt gr ON gr.id = b."goodsReceiptId"`);
    expect(boxes.every((b: { product_supplier: number; receipt_supplier: number }) => b.product_supplier === b.receipt_supplier)).toBe(true);
    await expect(ds.query(`INSERT INTO product ("categoryId", name, "basePrice") VALUES (1, 'בלי ספק', 1)`)).rejects.toThrow();
  });
});
