import { AssistantLowStockDal } from '../Assistant/Dal/AssistantLowStock.dal';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Client } from 'pg';
import { DataSource } from 'typeorm';
import { buildDataSourceOptions } from '../database/data-source';
import { ALL_ENTITIES, ProductCategoryEntity, SeasonEntity, UserEntity } from '../entities/entities';
import { InventoryDal } from '../Inventory/Dal/Inventory.dal';
import { InventoryService } from '../Inventory/Service/Inventory.servise';
import { runAsUser } from '../Shared/Tenant/Tenant.helpers';

const url = process.env['DATABASE_URL'];
const d = url ? describe : describe.skip;

d('מלאי לכלי העוזר: בעלות מול PostgreSQL', () => {
  const schema = `test_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  let ds: DataSource;
  let service: InventoryService;
  const seasons: Record<string, number> = {};
  const users: Record<string, number> = {};

  beforeAll(async () => {
    const c = new Client({ connectionString: url });
    await c.connect();
    await c.query(`CREATE SCHEMA "${schema}"`);
    await c.end();
    const mod = await Test.createTestingModule({
      imports: [TypeOrmModule.forRoot(buildDataSourceOptions({ ...process.env, DB_SCHEMA: schema })), TypeOrmModule.forFeature(ALL_ENTITIES)],
      providers: [InventoryService, AssistantLowStockDal, InventoryDal],
    }).compile();
    ds = mod.get(DataSource);
    service = mod.get(InventoryService);
    for (const who of ['a', 'b']) {
      const u = await ds.getRepository(UserEntity).save({ email: `${who}@example.test`, passwordHash: 'x' });
      users[who] = u.id;
      const cat = await ds.getRepository(ProductCategoryEntity).save({ userId: u.id, name: 'קטגוריה' });
      const s = await ds.getRepository(SeasonEntity).save({ userId: u.id, categoryId: cat.id, year: 2026, name: `עונה ${who}`, startDate: 1, endDate: 2, active: true });
      seasons[who] = s.id;
    }
  }, 60000);
  afterAll(async () => {
    await ds?.destroy();
    const c = new Client({ connectionString: url });
    await c.connect();
    await c.query(`DROP SCHEMA "${schema}" CASCADE`);
    await c.end();
  });

  it('מלאי של עונה ריקה של המשתמש: רשימה ריקה', async () => {
    expect(await runAsUser(users['a'], () => service.availability(seasons['a']))).toEqual([]);
  });

  it('עונה של משתמש אחר לא מחזירה שורות (והחיבור בשרת מוסיף בדיקת בעלות לפני הקריאה)', async () => {
    expect(await runAsUser(users['a'], () => service.availability(seasons['b']))).toEqual([]);
  });
});
