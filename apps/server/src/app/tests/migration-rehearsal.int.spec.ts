import { DataSource } from 'typeorm';
import { Client } from 'pg';
import { createHash } from 'crypto';
import { buildDataSourceOptions } from '../database/data-source';
// Local rehearsal only: synthetic prior-state rows, disposable local Postgres. Never point at a shared DB.
const url = process.env.DATABASE_URL;
const ts = (c: any) => Number(/(\d{13})$/.exec(c.name)![1]);
const mk = (schema: string, upTo: number) => {
  const o: any = buildDataSourceOptions({ ...process.env, DB_SCHEMA: schema });
  return new DataSource({ ...o, migrationsRun: false, migrations: o.migrations.filter((m: any) => ts(m) <= upTo) });
};
const full = (schema: string) => new DataSource({ ...(buildDataSourceOptions({ ...process.env, DB_SCHEMA: schema }) as any), migrationsRun: false });
const H = 'a'.repeat(64);
(url ? describe : describe.skip)('populated-schema migration rehearsal (synthetic, local)', () => {
  const made: string[] = [];
  const setup = async (name: string) => {
    const schema = `rehearse_${name}_${Date.now()}`; made.push(schema);
    const c = new Client({ connectionString: url }); await c.connect(); await c.query(`CREATE SCHEMA "${schema}"`); await c.end();
    const pre = mk(schema, 1764100001000); await pre.initialize(); await pre.runMigrations();
    await pre.query(`INSERT INTO app_user(id,email,"passwordHash") VALUES (11,'owner11@example.invalid','x')`);
    return { schema, pre };
  };
  const allow = (ds: DataSource, id: string, enabled: boolean) => ds.query(
    `INSERT INTO assistant_final18_qa_allowance(id,enabled,site,owner,campaign_id,free,zdr,since_ms,until_ms,roster_sha256,conversations,baseline_last_id,baseline_count,baseline_sha256,approval_source)
     VALUES($1,$2,'seasonal-manager-dev',11,'final18_consumption_20261122',true,true,1000,2000,$3,$4,1,1,$3,'synthetic')`, [id, enabled, H, Array.from({ length: 18 }, (_, i) => i + 1)]);
  afterAll(async () => { const c = new Client({ connectionString: url }); await c.connect(); for (const s of made) await c.query(`DROP SCHEMA IF EXISTS "${s}" CASCADE`); await c.end(); });

  it('disabled legacy allowance + populated ledger: migrations 2,3 succeed, rows and ledger preserved, still disabled', async () => {
    const { schema, pre } = await setup('dis');
    const id = '11111111-1111-4111-8111-111111111111';
    await allow(pre, id, false);
    await pre.query(`INSERT INTO assistant_token_ledger("atMs",reserved,actual,state,campaign_id) VALUES (5,100,100,'done','historical')`);
    const snap = async (d: DataSource) => createHash('sha256').update(JSON.stringify([await d.query('SELECT * FROM assistant_final18_qa_allowance ORDER BY id'), await d.query('SELECT * FROM assistant_token_ledger ORDER BY id')])).digest('hex');
    const before = await snap(pre); await pre.destroy();
    const post = full(schema); await post.initialize(); await post.runMigrations();
    expect(await snap(post)).toBe(before);
    expect((await post.query('SELECT enabled FROM assistant_final18_qa_allowance'))[0].enabled).toBe(false);
    expect((await post.query("SELECT count(*)::int n FROM assistant_final18_qa_allowance WHERE enabled"))[0].n).toBe(0);
    await expect(post.query(`UPDATE assistant_final18_qa_allowance SET enabled=true WHERE id=$1`, [id])).rejects.toThrow(/retired_qa_campaign/);
    await expect(post.query(`DELETE FROM assistant_final18_qa_allowance`)).rejects.toThrow(/immutable_qa_allowance_delete/);
    await post.destroy();
  });

  it('ENABLED legacy allowance: migration 2 aborts, nothing partially applied, schema and rows unchanged', async () => {
    const { schema, pre } = await setup('en');
    await allow(pre, '22222222-2222-4222-8222-222222222222', true);
    const before = await pre.query('SELECT * FROM assistant_final18_qa_allowance');
    const cons = async (d: DataSource) => (await d.query(`SELECT pg_get_constraintdef(oid) d FROM pg_constraint WHERE conname='assistant_final18_qa_allowance_campaign_id_check'`))[0].d;
    const c0 = await cons(pre); await pre.destroy();
    const post = full(schema); await post.initialize();
    await expect(post.runMigrations()).rejects.toThrow(/legacy_qa_campaign_still_enabled/);
    expect(await cons(post)).toBe(c0);
    expect(await post.query('SELECT * FROM assistant_final18_qa_allowance')).toEqual(before);
    const done = (await post.query('SELECT name FROM migrations ORDER BY id DESC LIMIT 1'))[0].name;
    expect(done).toMatch(/AddAssistantFinal18Qa/);
    await post.destroy();
  });

  it('constraint mismatch: a row outside the successor check (wrong campaign / wrong max_reserved) is refused at DDL time or insert time, never silently accepted', async () => {
    const { schema, pre } = await setup('mm');
    await expect(pre.query(`INSERT INTO assistant_final18_qa_allowance(id,site,owner,campaign_id,free,zdr,since_ms,until_ms,roster_sha256,conversations,baseline_last_id,baseline_count,baseline_sha256,approval_source,max_reserved)
      VALUES('33333333-3333-4333-8333-333333333333','seasonal-manager-dev',11,'final18_consumption_20261122',true,true,1,2,$1,$2,1,1,$1,'s',99999)`, [H, Array.from({ length: 18 }, (_, i) => i + 1)])).rejects.toThrow(/check/);
    await pre.destroy();
    const post = full(schema); await post.initialize(); await post.runMigrations();
    await expect(post.query(`INSERT INTO assistant_final18_qa_allowance(id,site,owner,campaign_id,free,zdr,since_ms,until_ms,roster_sha256,conversations,baseline_last_id,baseline_count,baseline_sha256,approval_source,max_reserved)
      VALUES('44444444-4444-4444-8444-444444444444','seasonal-manager-dev',11,'final18_typed_20261122_v3',true,true,1,2,$1,$2,1,1,$1,'s',72477)`, [H, Array.from({ length: 18 }, (_, i) => i + 1)])).rejects.toThrow(/check/);
    await expect(post.query(`INSERT INTO assistant_final18_qa_allowance(id,site,owner,campaign_id,free,zdr,since_ms,until_ms,roster_sha256,conversations,baseline_last_id,baseline_count,baseline_sha256,approval_source)
      VALUES('55555555-5555-4555-8555-555555555555','seasonal-manager-dev',11,'final18_strict_20261122_v2',true,true,1,2,$1,$2,1,1,$1,'s')`, [H, Array.from({ length: 18 }, (_, i) => i + 1)])).rejects.toThrow(/retired_qa_campaign/);
    await post.destroy();
  });

  it('pre-AI server schema (through 1764000000000) populated with users and ledger rows: all four AI migrations apply, data intact, AI tables empty, no allowance enabled', async () => {
    const schema = `rehearse_pre_${Date.now()}`; made.push(schema);
    const c = new Client({ connectionString: url }); await c.connect(); await c.query(`CREATE SCHEMA "${schema}"`); await c.end();
    const pre = mk(schema, 1764000000000); await pre.initialize(); await pre.runMigrations();
    await pre.query(`INSERT INTO app_user(id,email,"passwordHash") VALUES (11,'o@example.invalid','x'),(12,'p@example.invalid','y')`);
    await pre.query(`INSERT INTO assistant_token_ledger("atMs",reserved,actual,state) VALUES (1,10,10,'done'),(2,20,0,'reserved')`);
    const snap = async (d: DataSource) => createHash('sha256').update(JSON.stringify([await d.query('SELECT id,email FROM app_user ORDER BY id'), await d.query('SELECT "atMs",reserved,actual,state FROM assistant_token_ledger ORDER BY id')])).digest('hex');
    const before = await snap(pre); await pre.destroy();
    const post = full(schema); await post.initialize(); await post.runMigrations();
    expect(await snap(post)).toBe(before);
    expect((await post.query('SELECT count(*)::int n FROM assistant_final18_qa_allowance'))[0].n).toBe(0);
    expect((await post.query('SELECT max(timestamp)::text m FROM migrations'))[0].m).toBeTruthy();
    expect((await post.query("SELECT count(*)::int n FROM migrations WHERE name LIKE 'AddAssistant%'"))[0].n).toBeGreaterThanOrEqual(4);
    await post.destroy();
  });
});
