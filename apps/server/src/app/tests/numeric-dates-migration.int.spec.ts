import { DataSource } from 'typeorm';
import { MIGRATIONS } from '../database/data-source';
import { SECURITY_MIGRATIONS } from '../../../../security/src/app/database/data-source';

const url = process.env['DATABASE_URL'];
const suite = url ? describe : describe.skip;
const instant = '2026-07-01T21:45:12.123Z';
const epoch = Date.parse(instant);
const anchor = Date.parse('2026-07-01T00:00:00Z');

suite('numeric date migration preserves UTC days/instants at approved millisecond precision', () => {
  for (const [index, zone] of ['UTC', 'Asia/Jerusalem', 'America/New_York'].entries()) {
    it(`up/down/up preserves rows, sessions, snapshots and 26 date columns under ${zone}`, async () => {
      const prefix = `epoch_${Date.now()}_${index}`;
      const admin = new DataSource({ type: 'postgres', url });
      await admin.initialize();
      const stores: DataSource[] = [];
      try {
        for (const [label, migrations] of [['app', MIGRATIONS], ['sec', SECURITY_MIGRATIONS]] as const) {
          const schema = `${prefix}_${label}`;
          await admin.query(`CREATE SCHEMA "${schema}"`);
          const ds = new DataSource({ type: 'postgres', url, migrations: [...migrations.slice(0, migrations.findIndex((m) => m.name.startsWith('NumericEpochDates')))], extra: { options: `-c search_path=${schema}` } });
          stores.push(ds);
          await ds.initialize();
          await ds.runMigrations();
          const q = ds.createQueryRunner();
          await q.connect();
          try {
            await q.query(`SET TIME ZONE '${zone}'`);
            await q.query(`INSERT INTO app_user (id,email,"passwordHash","createdAt","lockedUntil") VALUES (99,'migration@test.local','preserved-hash','2026-07-01 21:45:12.123789','2026-07-01 21:45:12.123789')`);
            if (label === 'app') {
              await q.query(`INSERT INTO product_category (id,"userId",name) VALUES (99,99,'migration')`);
              await q.query(`INSERT INTO season (id,"userId","categoryId",year,name,"startDate","endDate") VALUES (99,99,99,2026,'migration','2026-07-01','2026-07-02')`);
              await q.query(`INSERT INTO cancelled_order ("userId","transactionId","seasonId","customerId","cancelledAt",rows,"originalRecords") VALUES (99,'00000000-0000-4000-8000-000000000001',99,99,$1,$2::jsonb,$3::jsonb)`, [instant, JSON.stringify([{createdAt: instant,cancelledAt: instant}]), JSON.stringify([{createdAt: instant}])]);
            } else {
              await q.query(`INSERT INTO auth_session ("tokenHash","userId","createdAt","expiresAt","revokedAt") VALUES ('preserved-token',99,'2026-07-01 21:45:12.123789','2026-07-01 21:45:12.123789',$1)`, [instant]);
              await q.query(`INSERT INTO legacy_exchange ("legacyTokenHash","userId","sessionTokenHash","exchangedAt","closedAt") VALUES ('preserved-legacy',99,'preserved-token','2026-07-01 21:45:12.123789','2026-07-01 21:45:12.123789')`);
            }
            const Migration = migrations.find((m) => m.name.startsWith('NumericEpochDates')) as (typeof migrations)[number];
            const migration = new Migration();
            for (let cycle = 0; cycle < 2; cycle++) {
              await migration.up(q);
              const defaults: { column_default: string }[] = await q.query(`SELECT column_default FROM information_schema.columns WHERE table_schema=$1 AND data_type='bigint' AND column_default ILIKE '%epoch%'`, [schema]);
              expect(defaults).toHaveLength(3);
              expect(defaults.every((d) => /floor/i.test(d.column_default))).toBe(true);
              const dates = await q.query(`SELECT table_name,column_name,data_type FROM information_schema.columns WHERE table_schema=$1 AND (column_name LIKE '%At' OR column_name IN ('startDate','endDate','dueDate','lockedUntil')) ORDER BY table_name,column_name`, [schema]);
              expect(dates).toHaveLength(label === 'app' ? 19 : 7);
              expect(dates.every((c: {data_type: string}) => c.data_type === 'bigint')).toBe(true);
              const [user] = await q.query(`SELECT "createdAt","lockedUntil","passwordHash" FROM app_user WHERE id=99`);
              expect(Number(user.createdAt)).toBe(epoch);
              expect(Number(user.lockedUntil)).toBe(epoch);
              expect(user.passwordHash).toBe('preserved-hash');
              if (label === 'app') {
                const [season] = await q.query('SELECT "startDate" FROM season WHERE id=99');
                expect(Number(season.startDate)).toBe(anchor);
                const [cancelled] = await q.query('SELECT * FROM cancelled_order');
                expect(Number(cancelled.cancelledAt)).toBe(epoch);
                expect(cancelled.rows).toEqual([{createdAt: epoch,cancelledAt: epoch}]);
                expect(cancelled.originalRecords).toEqual([{createdAt: epoch}]);
              } else {
                const [session] = await q.query('SELECT * FROM auth_session');
                for (const key of ['createdAt','expiresAt','revokedAt']) expect(Number(session[key])).toBe(epoch);
                expect(session.tokenHash).toBe('preserved-token');
                const [legacy] = await q.query('SELECT * FROM legacy_exchange');
                for (const key of ['exchangedAt','closedAt']) expect(Number(legacy[key])).toBe(epoch);
              }
              if (!cycle) await migration.down(q);
            }
            console.log(label, zone, 'catalog, floor rule and millisecond roundtrip verified');
          } finally { await q.release(); }
        }
      } finally {
        for (const ds of stores) if (ds.isInitialized) await ds.destroy();
        for (const label of ['app','sec']) await admin.query(`DROP SCHEMA IF EXISTS "${prefix}_${label}" CASCADE`);
        await admin.destroy();
      }
    }, 60000);
  }
});
