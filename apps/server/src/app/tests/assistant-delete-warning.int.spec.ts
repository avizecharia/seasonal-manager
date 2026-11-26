import { DataSource } from 'typeorm';
import { randomUUID } from 'crypto';
import { buildDataSourceOptions } from '../database/data-source';
import { AssistantActionCore } from '../Assistant/Actions/AssistantAction.core';
import { CatalogActionAdapter } from '../Assistant/Actions/CatalogAction.adapter';
import { runAsUser } from '../Shared/Tenant/Tenant.helpers';
const url = process.env.DATABASE_URL;
(url ? describe : describe.skip)('permanent-delete wording vs archive on real PostgreSQL', () => {
  let root: DataSource, ds: DataSource, core: AssistantActionCore, conv: number; const schema = 'delwarn_' + Date.now();
  const as = <T>(f: () => T) => runAsUser(11, f);
  beforeAll(async () => {
    root = new DataSource({ type: 'postgres', url }); await root.initialize(); await root.query(`CREATE SCHEMA "${schema}"`);
    ds = new DataSource(buildDataSourceOptions({ ...process.env, DB_SCHEMA: schema })); await ds.initialize();
    await ds.query('INSERT INTO app_user(id,email,"passwordHash") VALUES(11,$1,$2)', ['synthetic@example.invalid', 'not-a-login']);
    [{ id: conv }] = await ds.query('INSERT INTO assistant_conversation("userId",title,"createdAt","updatedAt") VALUES(11,$1,1,1) RETURNING id', ['QA']);
    core = new AssistantActionCore(ds, [new CatalogActionAdapter()], () => true, undefined, { assert: async () => {}, afterCommit: async () => {} });
  });
  afterAll(async () => { await ds?.destroy(); await root.query(`DROP SCHEMA "${schema}" CASCADE`); await root.destroy(); });
  it('unused customer: preview says permanent and cannot be restored; commit deletes; restore then fails', async () => {
    const [{ id }] = await ds.query('INSERT INTO customer("userId",name) VALUES(11,$1) RETURNING id', ['לקוח לא בשימוש']);
    const r: any = await as(() => core.review(conv, randomUUID(), [{ kind: 'customer.remove', targetId: id }]));
    const title = JSON.stringify(r.preview ?? r.items ?? r);
    expect(title).toContain('לצמיתות');
    expect(title).toContain('לא ניתן לשחזר');
    await as(() => core.commit(r.confirmationId ?? r.id, r.fingerprint));
    expect((await ds.query('SELECT count(*)::int n FROM customer WHERE id=$1', [id]))[0].n).toBe(0);
    await expect(as(() => core.review(conv, randomUUID(), [{ kind: 'customer.restore', targetId: id }]))).rejects.toThrow();
  });
  it('customer with history: preview says archive (not permanent) and restore works', async () => {
    const [{ id }] = await ds.query('INSERT INTO customer("userId",name) VALUES(11,$1) RETURNING id', ['לקוח עם היסטוריה']);
    const [{ id: cat }] = await ds.query('INSERT INTO product_category("userId",name) VALUES(11,$1) RETURNING id', ['ק']);
    const [{ id: season }] = await ds.query('INSERT INTO season("userId","categoryId",year,name,"startDate","endDate",active) VALUES(11,$1,2026,$2,1,2,true) RETURNING id', [cat, 'עונה']);
    await ds.query('INSERT INTO payment("userId",direction,"customerId",amount,"paidAt",method,"seasonId") VALUES(11,$1,$2,10,1,$3,$4)', ['from_customer', id, 'cash', season]);
    const r: any = await as(() => core.review(conv, randomUUID(), [{ kind: 'customer.remove', targetId: id }]));
    const t = JSON.stringify(r.preview ?? r.items ?? r);
    expect(t).toContain('לארכיון'); expect(t).not.toContain('לצמיתות');
    await as(() => core.commit(r.confirmationId ?? r.id, r.fingerprint));
    const r2: any = await as(() => core.review(conv, randomUUID(), [{ kind: 'customer.restore', targetId: id }]));
    await as(() => core.commit(r2.confirmationId ?? r2.id, r2.fingerprint));
  });
});
