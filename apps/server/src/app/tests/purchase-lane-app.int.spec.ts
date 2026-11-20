import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { randomUUID } from 'crypto';
import { buildDataSourceOptions } from '../database/data-source';
import { hashPassword, signSession } from '../Auth/Helpers/Auth.helpers';
import { PurchaseEntity, SeasonEntity, ProductCategoryEntity } from '../entities/entities';
import { seedFixtures } from './fixtures';
import { runAsUser } from '../Shared/Tenant/Tenant.helpers';
import { ASSISTANT_ENGINE } from '../Assistant/Helpers/Assistant.engine';

/**
 * Purchase lane in the actual AppModule over HTTP, disposable local only:
 * proves the request path end to end AND post-restart recovery - after the
 * app goes down and boots again against the same database, the recovery
 * endpoint returns the original receipt and a retried confirmation cannot
 * duplicate the purchase.
 * Run: PURCHASE_APP_ACCEPTANCE=1 node apps/server/src/app/tests/browser/run-purchase-commit-local.mjs apps/server/src/app/tests/purchase-lane-app.int.spec.ts
 */
const run = process.env['PURCHASE_APP_ACCEPTANCE'] === '1';
(run ? describe : describe.skip)('purchase lane in actual AppModule, disposable local only', () => {
  it('create/turn/confirm over HTTP, recovery across an app restart, no duplicate', async () => {
    const prior = { ...process.env };
    const schema = `purchaselane_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
    const url = process.env['DATABASE_URL'];
    if (!url || new URL(url).hostname !== '127.0.0.1' && new URL(url).hostname !== 'localhost') throw Error('loopback_only');
    const root = new DataSource({ type: 'postgres', url, migrationsRun: false, synchronize: false });
    await root.initialize();
    await root.query(`CREATE SCHEMA "${schema}"`);
    Object.assign(process.env, {
      DB_SCHEMA: schema,
      AUTH_SECRET: 'purchase-lane-local-fake-auth-secret-123456789',
      SITE_NAME: 'seasonal-manager-dev',
      ASSISTANT_ENGINE_ENABLED: '0',
      SEED_DEMO: 'false',
    });
    const ds = new DataSource(buildDataSourceOptions());
    await ds.initialize();
    const applied = await ds.query('SELECT name FROM migrations WHERE name=$1', ['AddChatSupplierPurchaseProposals1763900001000']);
    expect(applied).toHaveLength(1);
    await ds.query('INSERT INTO app_user(id,email,"passwordHash",role,"mustChangePassword") VALUES(11,$1,$2,$3,false),(12,$4,$2,$3,false)',
      ['lane-owner@example.invalid', hashPassword('local-only-fixture'), 'user', 'lane-foreign@example.invalid']);
    await runAsUser(11, () => seedFixtures(ds, 11));
    const [cat] = await ds.getRepository(ProductCategoryEntity).find();
    const [season] = await ds.getRepository(SeasonEntity).find({ where: { categoryId: cat.id } });

    const engine = { isEnabled: () => false, reply: async () => { throw Error('provider_forbidden'); } };
    const call = async (path: string, body?: unknown, owner: number | null = 11, method = body === undefined ? 'GET' : 'POST', headers: Record<string, string> = {}) => {
      const r = await fetch(`http://127.0.0.1:3000/api/` + path, {
        method,
        headers: { 'content-type': 'application/json', ...(owner === null ? {} : { cookie: `sid=${signSession(11 === owner ? 11 : owner)}` }), ...headers },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return { status: r.status, body: await r.json().catch(() => null) };
    };
    const boot = async (): Promise<INestApplication> => {
      const { AppModule } = await import('../app.module');
      const mod = await Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(ASSISTANT_ENGINE).useValue(engine)
        .compile();
      const app = mod.createNestApplication();
      app.setGlobalPrefix('api');
      await app.listen(3000, '127.0.0.1');
      return app;
    };

    let app: INestApplication | undefined;
    try {
      app = await boot();
      // Auth and owner isolation.
      expect((await call('assistant/purchase-proposals', {}, null)).status).toBe(401);
      const created = await call('assistant/purchase-proposals', {});
      expect(created.status).toBe(201);
      const id = created.body.id;
      expect(created.body.kind).toBe('purchase_proposal');
      expect((await call(`assistant/purchase-proposals/${id}`, undefined, 12)).status).toBe(404);
      expect((await call(`assistant/conversations/${id}/messages`)).status).toBe(404);

      const key = randomUUID();
      const content = `עונה: ${season.name}\nספק: משה כהן - מושב\nסוג: רגיל\nשורה: מצה שמורה | 10 | 20 | מחיר 3.5`;
      const snap = await call(`assistant/purchase-proposals/${id}/messages`, { content, clientMessageId: key, expectedRevision: 0 });
      expect(snap.status).toBe(201);
      expect(snap.body.preview.readyForReview).toBe(true);
      expect(snap.body.preview.saved).toBe(false);

      // The confirm endpoint requires the proposal-save CSRF header and the
      // reviewer's explicit status choice (validation precedes the guard).
      expect(
        (await call(`assistant/purchase-proposals/${id}/confirm`, {}, 11, 'POST', { 'x-proposal-request': '1' })).status,
      ).toBe(400);
      expect(
        (await call(`assistant/purchase-proposals/${id}/confirm`, { status: 'active' })).status,
      ).toBe(403);
      const confirmed = await call(`assistant/purchase-proposals/${id}/confirm`, { status: 'active' }, 11, 'POST', { 'x-proposal-request': '1' });
      expect(confirmed.status).toBe(201);
      const receipt = confirmed.body.receipt;
      expect(receipt.totalCents).toBe(70000);
      expect(receipt.status).toBe('active');
      const savedPurchase = await ds.getRepository(PurchaseEntity).findOneByOrFail({ id: receipt.purchaseId });
      expect(savedPurchase.status).toBe('active');
      expect(savedPurchase.activatedAt).toEqual(expect.any(Number));

      // Client-uncertain path: recovery returns exactly what confirm returned.
      const recovered = await call(`assistant/purchase-proposals/${id}/recovery`);
      expect(recovered.body).toEqual({ receipt });

      // The saved lane is listed (owner-scoped) so it can be reopened after a
      // reload, and the reopened snapshot reports saved with its receipt.
      const list = await call('assistant/conversations');
      expect(list.status).toBe(200);
      expect(list.body.some((c: { id: number; kind: string }) => c.id === id && c.kind === 'purchase_proposal')).toBe(true);
      const reopened = await call(`assistant/purchase-proposals/${id}`);
      expect(reopened.body.preview.saved).toBe(true);
      expect(reopened.body.receipt).toEqual(receipt);

      // Simulate crash: close the app entirely, boot again on the same schema.
      await app.close();
      app = await boot();
      const afterRestart = await call(`assistant/purchase-proposals/${id}/recovery`);
      expect(afterRestart.body).toEqual({ receipt });
      const replayed = await call(`assistant/purchase-proposals/${id}/confirm`, { status: 'active' }, 11, 'POST', { 'x-proposal-request': '1' });
      expect(replayed.status).toBe(201);
      expect(replayed.body.receipt).toEqual(receipt);
      const purchases = await ds.getRepository(PurchaseEntity).count();
      expect(purchases).toBe(1);
    } finally {
      if (app) await app.close().catch(() => undefined);
      Object.assign(process.env, prior);
      for (const k of Object.keys(process.env)) if (!(k in prior)) delete process.env[k];
      await ds.destroy().catch(() => undefined);
      await root.query(`DROP SCHEMA "${schema}" CASCADE`).catch(() => undefined);
      await root.destroy();
    }
  }, 120000);
});
