import { DataSource, Migration, MigrationExecutor } from 'typeorm';
import { Client } from 'pg';
import { readdirSync } from 'fs';
import { join } from 'path';
import { buildDataSourceOptions } from '../database/data-source';
const url = process.env.DATABASE_URL;
(url ? describe : describe.skip)('hosted-like state: registered 0..3 plus historical 4..11 already executed', () => {
  it('app boot (runMigrations) is a no-op and does not throw on executed-but-unregistered migrations', async () => {
    const schema = `hostedlike_${Date.now()}`;
    const c = new Client({ connectionString: url }); await c.connect(); await c.query(`CREATE SCHEMA "${schema}"`);
    const ds = new DataSource({ ...(buildDataSourceOptions({ ...process.env, DB_SCHEMA: schema }) as any), migrationsRun: false });
    await ds.initialize(); await ds.runMigrations();
    const dir = join(__dirname, 'historical-migrations');
    for (const f of readdirSync(dir).filter((x) => /^17641000(0[4-9]|1[01])000/.test(x)).sort()) {
      const mod = require(join(dir, f)); const cls = Object.values(mod)[0] as any;
      const q = ds.createQueryRunner();
      await new MigrationExecutor(ds, q).executeMigration(new Migration(undefined, Number(f.slice(0, 13)), cls.name, new cls()));
      await q.release();
    }
    const n = (await ds.query('SELECT count(*)::int n FROM migrations'))[0].n;
    const again = await ds.runMigrations();
    expect(again.length).toBe(0);
    await ds.destroy();
    const ds2 = new DataSource({ ...(buildDataSourceOptions({ ...process.env, DB_SCHEMA: schema }) as any), migrationsRun: true });
    await ds2.initialize();
    expect((await ds2.query('SELECT count(*)::int n FROM migrations'))[0].n).toBe(n);
    await ds2.destroy(); await c.query(`DROP SCHEMA "${schema}" CASCADE`); await c.end();
  });
});
