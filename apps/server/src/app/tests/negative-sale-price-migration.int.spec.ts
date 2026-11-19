import { Client } from 'pg';
import { DataSource } from 'typeorm';
import { GoodsType, SaleMode } from '@seasonal-manager/shared-types';
import { buildDataSourceOptions } from '../database/data-source';
import { AllowNegativeRegularSalePrice1763700000000 } from '../database/1763700000000-AllowNegativeRegularSalePrice';
import { runAsUser } from '../Shared/Tenant/Tenant.helpers';
import { CustomerEntity, SaleEntity } from '../entities/entities';
import { seedFixtures } from './fixtures';

const url = process.env['DATABASE_URL'];
const d = url ? describe : describe.skip;
const schema = `migration_${Date.now()}`;

d('מיגרציית "מחיר מכירה שלילי בסחורה רגילה"', () => {
  let ds: DataSource;
  const migration = new AllowNegativeRegularSalePrice1763700000000();

  beforeAll(async () => {
    const admin = new Client({ connectionString: url });
    await admin.connect();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await admin.end();
    ds = new DataSource(buildDataSourceOptions({ ...process.env, DB_SCHEMA: schema }));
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

  it('מחיר שלילי נשמר עד הרצפה, נדחה מעבר לה, ורולבק מסרב בלי לגעת בנתונים כל עוד קיים מחיר שלילי', async () => {
    await seedFixtures(ds, 1);
    const sale = await ds.transaction((m) =>
      runAsUser(1, async () => {
        const customer = await m.save(CustomerEntity, { name: 'לקוח מחיר שלילי' });
        return m.save(SaleEntity, { seasonId: 1, customerId: customer.id, boxId: 1, mode: SaleMode.OnSpot, quantity: 2, overridePrice: -1.5 });
      })
    );
    expect(Number(sale.overridePrice)).toBe(-1.5);
    await expect(
      ds.query(`INSERT INTO sale ("userId", "seasonId", "customerId", "boxId", mode, quantity, "overridePrice") VALUES (1, 1, $1, $2, $3, 1, -1000000.01)`, [sale.customerId, sale.boxId, SaleMode.OnSpot])
    ).rejects.toThrow();

    await expect(migration.down(ds.createQueryRunner())).rejects.toThrow('negative price');
    expect((await ds.query(`SELECT COUNT(*)::int AS count FROM sale WHERE id = $1`, [sale.id]))[0].count).toBe(1);

    await ds.query(`DELETE FROM sale WHERE id = $1`, [sale.id]);
    await migration.down(ds.createQueryRunner());
    await expect(
      ds.query(`INSERT INTO sale ("userId", "seasonId", "customerId", "boxId", mode, quantity, "overridePrice") VALUES (1, 1, $1, $2, $3, 1, -1)`, [sale.customerId, sale.boxId, SaleMode.OnSpot])
    ).rejects.toThrow();

    await migration.up(ds.createQueryRunner());
    await ds.query(`INSERT INTO sale ("userId", "seasonId", "customerId", "boxId", mode, quantity, "overridePrice") VALUES (1, 1, $1, $2, $3, 1, -1)`, [sale.customerId, sale.boxId, SaleMode.OnSpot]);
  });
});
