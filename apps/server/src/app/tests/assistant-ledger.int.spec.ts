import {createHash} from 'crypto';
import { Client } from 'pg';
import { DataSource } from 'typeorm';
import { buildDataSourceOptions } from '../database/data-source';
import { DAY_MS, PostgresTokenLedger, TOKENS_PER_DAY_CAP, TOKENS_PER_MINUTE_CAP } from '../Assistant/Helpers/Assistant.ledger';

const url = process.env['DATABASE_URL'];
const d = url ? describe : describe.skip;

d('מונה הטוקנים של העוזר מול PostgreSQL', () => {
  const schema = `test_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  let ds: DataSource;
  let ledger: PostgresTokenLedger;
  const T0 = 10_000_000_000;

  beforeAll(async () => {
    const c = new Client({ connectionString: url });
    await c.connect();
    await c.query(`CREATE SCHEMA "${schema}"`);
    await c.end();
    ds = new DataSource({ ...buildDataSourceOptions({ ...process.env, DB_SCHEMA: schema }), migrationsRun: false } as never);
    await ds.initialize();
    await ds.runMigrations();
    ledger = new PostgresTokenLedger(ds);
  }, 60000);
  afterAll(async () => {
    await ds?.destroy();
    const c = new Client({ connectionString: url });
    await c.connect();
    await c.query(`DROP SCHEMA "${schema}" CASCADE`);
    await c.end();
  });
  beforeEach(() => ds.query('DELETE FROM assistant_token_ledger'));

  it('בקשות מקבילות לא עוברות את תקרת הדקה', async () => {
    const results = await Promise.all(Array.from({ length: 10 }, () => ledger.reserve(1500, T0)));
    expect(results.filter((r) => r.ok)).toHaveLength(TOKENS_PER_MINUTE_CAP / 1500);
    const rejected = results.find((r) => !r.ok);
    expect(rejected).toMatchObject({ ok: false, reason: 'minute' });
  });

  it('אחרי דקה החלון נפתח שוב', async () => {
    await ledger.reserve(TOKENS_PER_MINUTE_CAP, T0);
    expect(await ledger.reserve(10, T0 + 1000)).toMatchObject({ ok: false, reason: 'minute' });
    expect(await ledger.reserve(10, T0 + 61_000)).toMatchObject({ ok: true });
  });

  it('שימוש אמיתי גדול מהשמירה נספר בחלון הדקה', async () => {
    const r = await ledger.reserve(1000, T0);
    if (!r.ok) throw new Error('x');
    await ledger.settle(r.id, 5800);
    expect(await ledger.reserve(500, T0 + 1000)).toMatchObject({ ok: false, reason: 'minute' });
  });

  it('שימוש אמיתי קטן מהשמירה משחרר מקום ביום, וכישלון משאיר את השמירה', async () => {
    const a = await ledger.reserve(5000, T0);
    if (!a.ok) throw new Error('x');
    await ledger.settle(a.id, 100);
    const b = await ledger.reserve(5000, T0 + 61_000);
    if (!b.ok) throw new Error('x');
    await ledger.fail(b.id);
    const [row] = await ds.query(`SELECT COUNT(*)::int AS n, SUM(CASE WHEN state='done' THEN actual ELSE reserved END)::int AS day FROM assistant_token_ledger`);
    expect(row).toEqual({ n: 2, day: 5100 });
  });

  it('תקרת 24 שעות נאכפת', async () => {
    let t = T0;
    let ok = 0;
    for (;;) {
      const r = await ledger.reserve(5000, t);
      if ('reason' in r) { expect(r.reason).toBe('day'); break; }
      ok++;
      t += 61_000;
    }
    expect(ok).toBe(TOKENS_PER_DAY_CAP / 5000);
  });

  it('429 חוסם עד הזמן שנקבע', async () => {
    const r = await ledger.reserve(100, T0);
    if (!r.ok) throw new Error('x');
    await ledger.block(r.id, T0 + 30_000);
    expect(await ledger.reserve(100, T0 + 1000)).toMatchObject({ ok: false, reason: 'blocked' });
    expect(await ledger.reserve(100, T0 + 31_000)).toMatchObject({ ok: true });
  });

  it('תקרת קריאות: כל ניסיון נספר (גם נכשל, חסום או תקוע), ובקשות מקבילות לא עוברות אותה', async () => {
    const cap = { sinceMs: T0 - 1000, maxCalls: 3 };
    const results = await Promise.all(Array.from({ length: 8 }, () => ledger.reserve(10, T0, cap)));
    expect(results.filter((r) => r.ok)).toHaveLength(3);
    expect(results.filter((r) => !r.ok)).toEqual(expect.arrayContaining([expect.objectContaining({ reason: 'calls' })]));
    const ids = results.filter((r): r is { ok: true; id: number } => r.ok).map((r) => r.id);
    await ledger.fail(ids[0]);
    await ledger.settle(ids[1], 5);
    expect(await ledger.reserve(10, T0, cap)).toMatchObject({ ok: false, reason: 'calls' });
    expect(await ledger.reserve(10, T0, { sinceMs: T0 + 1, maxCalls: 3 })).toMatchObject({ ok: true });
    expect(await ledger.reserve(10, T0)).toMatchObject({ ok: true });
  });
  it('keeps attempts older than two days counted against a fixed campaign cap', async()=>{
    const now=Date.now(),since=now-4*DAY_MS;await ds.query('INSERT INTO assistant_token_ledger("atMs",reserved,state) VALUES($1,50,$2)',[since+1,'failed']);const ledger=new PostgresTokenLedger(ds);const result=await ledger.reserve(50,now,{sinceMs:since,maxCalls:1});expect(result.ok).toBe(false);expect((await ds.query('SELECT count(*)::int n FROM assistant_token_ledger'))[0].n).toBe(1);
  });

  it('separates fixed campaign budgets without deleting legacy rows or resetting on later windows',async()=>{
    await ds.query(`INSERT INTO assistant_token_ledger("atMs",reserved,state) SELECT $1,1,'failed' FROM generate_series(1,13)`,[T0-4*DAY_MS]);
    const cap={sinceMs:T0-100,maxCalls:2,campaignId:'general_test_fixed'};
    const r=await ledger.reserve(10,T0,cap);if(!r.ok)throw Error('reserve');await ledger.fail(r.id);
    const all=await Promise.all(Array.from({length:6},()=>ledger.reserve(10,T0,cap)));expect(all.filter(x=>x.ok)).toHaveLength(1);
    expect(await ledger.reserve(10,T0+5*DAY_MS,{...cap,sinceMs:T0+4*DAY_MS})).toMatchObject({ok:false,reason:'calls'});
    expect((await ds.query('SELECT count(*)::int n FROM assistant_token_ledger'))[0].n).toBe(15);
  });
  it('shares minute/day and provider backoff across named campaigns',async()=>{
    const a=await ledger.reserve(6000,T0,{sinceMs:0,maxCalls:4,campaignId:'campaign_a'});if(!a.ok)throw Error('reserve');
    expect(await ledger.reserve(1,T0,{sinceMs:0,maxCalls:4,campaignId:'campaign_b'})).toMatchObject({ok:false,reason:'minute'});
    await ledger.block(a.id,T0+1000);expect(await ledger.reserve(1,T0+1,{sinceMs:0,maxCalls:4,campaignId:'campaign_b'})).toMatchObject({ok:false,reason:'blocked'});
  });


  it('future actual settlements preserve history and minute floor under concurrent reservations',async()=>{
    await ds.query('INSERT INTO assistant_token_ledger("atMs",reserved,actual,state,campaign_id) VALUES($1,10000,500,$2,$3),($4,10000,NULL,$5,$3)',[T0-120000,'done','history_immutable',T0-3*DAY_MS,'failed']);
    const before=await ds.query("SELECT * FROM assistant_token_ledger WHERE campaign_id='history_immutable' ORDER BY id");const checksum=createHash('sha256').update(JSON.stringify(before)).digest('hex');
    const reservations=await Promise.all(Array.from({length:10},()=>ledger.reserve(1500,T0,{sinceMs:T0,maxCalls:4,campaignId:'future_metered'})));const accepted=reservations.filter((r):r is {ok:true;id:number}=>r.ok);expect(accepted).toHaveLength(4);await Promise.all(accepted.map(r=>ledger.settle(r.id,400)));
    expect(await ledger.reserve(100,T0+1000)).toMatchObject({ok:false,reason:'minute'});expect(await ledger.reserve(100,T0+61000,{sinceMs:T0,maxCalls:4,campaignId:'future_metered'})).toMatchObject({ok:false,reason:'calls'});
    const after=await ds.query("SELECT * FROM assistant_token_ledger WHERE campaign_id='history_immutable' ORDER BY id");expect(after).toEqual(before);expect(createHash('sha256').update(JSON.stringify(after)).digest('hex')).toBe(checksum);
    const [row]=await ds.query("SELECT SUM(actual)::int AS actual,SUM(reserved)::int AS reserved FROM assistant_token_ledger WHERE campaign_id='future_metered'");expect(row).toEqual({actual:1600,reserved:6000});
  });
  it('records a future overshoot and stop atomically without rewriting any old row',async()=>{
    await ds.query('INSERT INTO assistant_token_ledger("atMs",reserved,state,campaign_id) VALUES($1,50,$2,$3)',[T0-3*DAY_MS,'failed','old_overshoot_history']);const before=await ds.query("SELECT * FROM assistant_token_ledger WHERE campaign_id='old_overshoot_history'");const r=await ledger.reserve(1000,T0);if(!r.ok)throw Error('reservation');await ledger.overshoot(r.id,5800,T0+DAY_MS);
    const [row]=await ds.query('SELECT reserved,actual,state,"blockedUntilMs" FROM assistant_token_ledger WHERE id=$1',[r.id]);expect(row.reserved).toBe(1000);expect(row.actual).toBe(5800);expect(row.state).toBe('done');expect(Number(row.blockedUntilMs)).toBe(T0+DAY_MS);expect(await ledger.reserve(50,T0+61000)).toMatchObject({ok:false,reason:'blocked'});expect(await ds.query("SELECT * FROM assistant_token_ledger WHERE campaign_id='old_overshoot_history'")).toEqual(before);
  });
});
