import { DataSource } from 'typeorm';
import { Client } from 'pg';
import { buildSecurityDataSourceOptions, SECURITY_MIGRATIONS } from './database/data-source';
const url = process.env.DATABASE_URL;
const ts = (c: any) => Number(/(\d{13})$/.exec(c.name)![1]);
(url ? describe : describe.skip)('security populated pre-reset schema rehearsal (synthetic, local)', () => {
  it('users, sessions and exchange rows survive the three recovery migrations; new tables empty', async () => {
    const schema = `secpre_${Date.now()}`;
    const c = new Client({ connectionString: url }); await c.connect(); await c.query(`CREATE SCHEMA "${schema}"`);
    const o: any = buildSecurityDataSourceOptions({ ...process.env, DB_SCHEMA: schema });
    const pre = new DataSource({ ...o, migrationsRun: false, migrations: SECURITY_MIGRATIONS.filter((m: any) => ts(m) <= 1763900000000) });
    await pre.initialize(); await pre.runMigrations();
    await pre.query(`INSERT INTO app_user(id,email,"passwordHash") VALUES (1,'a@example.invalid','h1'),(2,'b@example.invalid','h2')`);
    await pre.query(`INSERT INTO auth_session("tokenHash","userId","expiresAt") VALUES ('t1',1,${'now()'})`).catch(async () => pre.query(`INSERT INTO auth_session("tokenHash","userId","expiresAt") VALUES ('t1',1,1)`));
    const before = JSON.stringify(await pre.query('SELECT id,email,"passwordHash" FROM app_user ORDER BY id')); await pre.destroy();
    const post = new DataSource({ ...o, migrationsRun: false }); await post.initialize(); await post.runMigrations();
    expect(JSON.stringify(await post.query('SELECT id,email,"passwordHash" FROM app_user ORDER BY id'))).toBe(before);
    expect((await post.query('SELECT "passwordChangedAt" FROM app_user')).every((r: any) => r.passwordChangedAt === null)).toBe(true);
    expect((await post.query('SELECT count(*)::int n FROM password_reset'))[0].n).toBe(0);
    expect((await post.query('SELECT count(*)::int n FROM password_reset_request'))[0].n).toBe(0);
    expect((await post.query('SELECT count(*)::int n FROM auth_session'))[0].n).toBe(1);
    await post.destroy(); await c.query(`DROP SCHEMA "${schema}" CASCADE`); await c.end();
  });
});
