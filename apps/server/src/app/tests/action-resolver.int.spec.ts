/**
 * Action candidate resolver - real DB evidence for the TypeORM read port and
 * end-to-end binding against seeded fixtures (same disposable embedded-PG
 * harness as purchase-commit.int.spec.ts). Read-only: the suite asserts the
 * port returns owned rows scoped per user and that ambiguous seeded names
 * (two suppliers sell an identically named product) never bind.
 */
import { DataSource } from 'typeorm';
import { buildDataSourceOptions } from '../database/data-source';
import { SeasonEntity, SupplierEntity } from '../entities/entities';
import { seedFixtures } from './fixtures';
import type { ActionCandidate } from '../Assistant/Actions/AssistantAction.candidate';
import type { ActionChatContext } from '../Assistant/Actions/AssistantAction.interpreter';
import {
  AssistantActionResolver,
  createTypeOrmActionResolverReads,
} from '../Assistant/Actions/AssistantAction.resolver';

jest.setTimeout(120000);

const url = process.env['DATABASE_URL'];
const OWNER = 1;
let OTHER = 0;
const runId = Math.floor(Math.random() * 1e9);
let ds: DataSource;
let resolver: AssistantActionResolver;
let seasonId = 0;
let ctx: ActionChatContext;

beforeAll(async () => {
  ds = new DataSource(buildDataSourceOptions({ ...process.env }));
  await ds.initialize();
  const [{ id: otherId }] = await ds.query(
    `INSERT INTO app_user (email, "passwordHash") VALUES ($1,'!') RETURNING id`,
    [`resolver-other-${runId}@seasonal.local`],
  );
  OTHER = otherId;
  await seedFixtures(ds, OWNER);
  await seedFixtures(ds, OTHER);
  const season = await ds.getRepository(SeasonEntity).findOneByOrFail({
    userId: OWNER,
    name: 'ארבעת המינים 2026',
  });
  seasonId = season.id;
  resolver = new AssistantActionResolver(createTypeOrmActionResolverReads(ds));
  ctx = { currentSeasonId: seasonId, ownerId: OWNER, conversationId: 1, previousActions: [] };
});

afterAll(async () => {
  await ds?.destroy();
});

const candidate = (over: Partial<ActionCandidate>): ActionCandidate => ({
  kind: 'product.create',
  fields: [],
  ...over,
});
const f = (path: string, value: string | number, evidence?: string) => ({
  path,
  value,
  evidence: evidence ?? String(value),
});

(url ? describe : describe.skip)('action resolver read port (embedded PG, real migrations)', () => {
  it('הפורט מחזיר רק רשומות של הבעלים ומאפשר קשירה יחידה מול ה-db האמיתי', async () => {
    const text = 'צור מוצר אתרוג דגן מספק משה כהן - מושב במחיר 88';
    const out = await resolver.resolve(
      candidate({
        fields: [
          f('supplier', 'משה כהן - מושב'),
          f('name', 'אתרוג דגן'),
          f('basePrice', 88, '88'),
        ],
      }),
      text,
      ctx,
    );
    const supplier = await ds
      .getRepository(SupplierEntity)
      .findOneByOrFail({ userId: OWNER, name: 'משה כהן - מושב' });
    expect(out).toEqual([
      {
        kind: 'product.create',
        input: {
          seasonId,
          supplierId: supplier.id,
          name: 'אתרוג דגן',
          basePrice: 88,
          carryOver: true,
          alertThreshold: 0,
        },
      },
    ]);
  });

  it('שם מוצר זהה אצל שני ספקים (כמו בפיקסצר) הוא דו-משמעי: null, לא ניחוש', async () => {
    // Fixtures seed אתרוג/etrog/mehudar under two different suppliers.
    const text = 'תעדכן את אתרוג למחיר 130';
    const out = await resolver.resolve(
      candidate({
        kind: 'product.update',
        target: { label: 'אתרוג', evidence: 'אתרוג' },
        fields: [f('basePrice', 130, '130')],
      }),
      text,
      ctx,
    );
    expect(out).toBeNull();
  });

  it('מוצר של משתמש אחר אינו נקשר: הבעלים רואים רק את שלהם', async () => {
    // OTHER has the same fixture product names; OWNER's context must never
    // bind OTHER's rows, and OTHER's context binds its own independently.
    const text = 'תמחק את מצה שמורה';
    const asOther = await resolver.resolve(
      candidate({ kind: 'product.remove', target: { label: 'מצה שמורה', evidence: 'מצה שמורה' } }),
      text,
      { ...ctx, ownerId: OTHER, currentSeasonId: undefined },
    );
    const asOwner = await resolver.resolve(
      candidate({ kind: 'product.remove', target: { label: 'מצה שמורה', evidence: 'מצה שמורה' } }),
      text,
      ctx,
    );
    expect(asOther).toHaveLength(1);
    expect(asOwner).toHaveLength(1);
    expect(asOther![0].targetId).not.toBe(asOwner![0].targetId);
  });

  it('מוצר בשם ייחודי (דרגה a) נקשר מול ה-db האמיתי', async () => {
    const rows = await createTypeOrmActionResolverReads(ds).listProducts(OWNER);
    const lulav = rows.find((r) => r.name === 'לולב' && !r.archivedAt);
    expect(lulav?.supplierId).toEqual(expect.any(Number));
    expect(rows.every((r) => typeof r.categoryId === 'number')).toBe(true);
  });
});
