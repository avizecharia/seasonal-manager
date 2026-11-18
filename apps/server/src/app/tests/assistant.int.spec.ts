import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { Client } from 'pg';
import { DataSource } from 'typeorm';
import { buildDataSourceOptions } from '../database/data-source';
import { ALL_ENTITIES } from '../entities/entities';
import { AuthController } from '../Auth/Control/Auth.controll';
import { AuthDal } from '../Auth/Dal/Auth.dal';
import { AuthMiddleware } from '../Auth/Helpers/Auth.middleware';
import { signSession } from '../Auth/Helpers/Auth.helpers';
import { AuthService } from '../Auth/Service/Auth.servise';
import { AssistantController } from '../Assistant/Control/Assistant.controll';
import { AssistantDal } from '../Assistant/Dal/Assistant.dal';
import { ASSISTANT_ENGINE, AssistantCallContext, AssistantEngine, AssistantHistoryItem } from '../Assistant/Helpers/Assistant.engine';
import { AssistantService } from '../Assistant/Service/Assistant.servise';

const url = process.env['DATABASE_URL'];
const d = url ? describe : describe.skip;

d('עוזר: היסטוריית שיחות מול PostgreSQL', () => {
  const schema = `test_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  let app: INestApplication;
  let base: string;
  const engine = { enabled: true, fail: false, delayMs: 0, calls: [] as AssistantHistoryItem[][], contexts: [] as (AssistantCallContext | undefined)[] };
  const fake: AssistantEngine = {
    isEnabled: () => engine.enabled,
    reply: async (history, ctx) => {
      engine.calls.push(history); engine.contexts.push(ctx);
      if (engine.delayMs) await new Promise((r) => setTimeout(r, engine.delayMs));
      if (engine.fail) throw new Error('boom');
      if (history[history.length - 1].content === 'הצג מלאי') return { text: 'מלאי: 550', providerText: 'הנה [inventory.table]' };
      return `תשובה ${history.length}`;
    },
  };

  beforeAll(async () => {
    process.env['AUTH_SECRET'] = 'test-secret-test-secret-test-secret-12';
    const c = new Client({ connectionString: url });
    await c.connect();
    await c.query(`CREATE SCHEMA "${schema}"`);
    await c.end();
    const mod = await Test.createTestingModule({
      imports: [TypeOrmModule.forRoot(buildDataSourceOptions({ ...process.env, DB_SCHEMA: schema })), TypeOrmModule.forFeature(ALL_ENTITIES)],
      controllers: [AuthController, AssistantController],
      providers: [AuthService, AuthDal, AssistantService, AssistantDal, { provide: ASSISTANT_ENGINE, useValue: fake }],
    }).compile();
    app = mod.createNestApplication();
    const guard = new AuthMiddleware(mod.get(DataSource));
    app.use((req: never, res: never, next: never) => guard.use(req, res, next));
    await app.init();
    await app.listen(0);
    base = await app.getUrl();
  }, 60000);

  afterAll(async () => {
    await app?.get(DataSource).destroy();
    await app?.close();
    const c = new Client({ connectionString: url });
    await c.connect();
    await c.query(`DROP SCHEMA "${schema}" CASCADE`);
    await c.end();
  });

  const call = (user: number, path: string, method = 'GET', body?: unknown) =>
    fetch(`${base}/assistant${path}`, {
      method,
      headers: { cookie: `sid=${signSession(user)}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const newConversation = async (user: number) => (await (await call(user, '/conversations', 'POST', {})).json()) as { id: number };
  const send = (user: number, id: number, content: string, clientMessageId = randomUUID()) =>
    call(user, `/conversations/${id}/messages`, 'POST', { clientMessageId, content });

  beforeEach(() => { engine.enabled = true; engine.fail = false; engine.delayMs = 0; engine.calls = []; engine.contexts = []; });

  it('passes a validated-shape UI hint with authenticated identity, never a body-supplied user id', async () => {
    const { id } = await newConversation(1);
    const res = await call(1, `/conversations/${id}/messages`, 'POST', { clientMessageId: randomUUID(), content: 'מה הרווח?', currentSeasonId: 71 });
    expect(res.status).toBe(201);
    expect(engine.contexts.at(-1)).toMatchObject({ userId: 1, currentSeasonId: 71 });
    const before = engine.calls.length;
    for (const hint of [-1, 0, 1.5, '71']) {
      const bad = await call(1, `/conversations/${id}/messages`, 'POST', { clientMessageId: randomUUID(), content: 'מה הרווח?', currentSeasonId: hint });
      expect(bad.status).toBe(400);
    }
    expect(engine.calls.length).toBe(before);
    const forged = await call(1, `/conversations/${id}/messages`, 'POST', { clientMessageId: randomUUID(), content: 'מה הרווח?', currentSeasonId: 71, userId: 2 });
    // The existing pipe strips unknown fields; authenticated identity still wins.
    expect(forged.status).toBe(201);
    expect(engine.contexts.at(-1)).toMatchObject({ userId: 1, currentSeasonId: 71 });
  });

  it('דורש התחברות', async () => {
    expect((await fetch(`${base}/assistant/conversations`)).status).toBe(401);
  });

  it('סטטוס משקף אם יש מנוע מחובר', async () => {
    expect(await (await call(1, '/status')).json()).toEqual({ enabled: true });
    engine.enabled = false;
    expect(await (await call(1, '/status')).json()).toEqual({ enabled: false });
  });

  it('מנוע כבוי: שליחה נדחית ושום דבר לא נשמר', async () => {
    const { id } = await newConversation(1);
    engine.enabled = false;
    const res = await send(1, id, 'שלום');
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ code: 'assistant_disabled' });
    engine.enabled = true;
    expect(await (await call(1, `/conversations/${id}/messages`)).json()).toEqual([]);
  });

  it('תור נשמר כזוג הודעות, כותרת מההודעה הראשונה, זמנים במילישניות', async () => {
    const before = Date.now();
    const { id } = await newConversation(1);
    const res = await send(1, id, '  מה המצב במלאי?  ');
    expect(res.status).toBe(201);
    const turn = await res.json();
    expect(turn.user).toMatchObject({ role: 'user', content: 'מה המצב במלאי?', conversationId: id });
    expect(turn.assistant).toMatchObject({ role: 'assistant', content: 'תשובה 1' });
    expect(typeof turn.user.createdAt).toBe('number');
    expect(turn.user.createdAt).toBeGreaterThanOrEqual(before);
    const list = (await (await call(1, '/conversations')).json()) as { id: number; title: string; updatedAt: number }[];
    expect(list.find((c) => c.id === id)).toMatchObject({ title: 'מה המצב במלאי?' });
    const msgs = (await (await call(1, `/conversations/${id}/messages`)).json()) as { role: string }[];
    expect(msgs.map((m) => m.role)).toEqual(['user', 'assistant']);
  });

  it('שליחה חוזרת עם אותו clientMessageId לא יוצרת תור כפול ולא קוראת למנוע שוב', async () => {
    const { id } = await newConversation(1);
    const key = randomUUID();
    const first = await (await send(1, id, 'פעם אחת', key)).json();
    const calls = engine.calls.length;
    const second = await (await send(1, id, 'פעם אחת', key)).json();
    expect(second.user.id).toBe(first.user.id);
    expect(engine.calls.length).toBe(calls);
    expect(((await (await call(1, `/conversations/${id}/messages`)).json()) as unknown[]).length).toBe(2);
  });

  it('שליחות מקבילות עם אותו מפתח: קריאה אחת למנוע ותור אחד, השנייה מקבלת את התור או "בטיפול"', async () => {
    const { id } = await newConversation(1);
    const key = randomUUID();
    engine.delayMs = 150;
    const results = await Promise.all([send(1, id, 'מקביל', key), send(1, id, 'מקביל', key), send(1, id, 'מקביל', key)]);
    engine.delayMs = 0;
    expect(engine.calls.length).toBe(1);
    const statuses = results.map((r) => r.status).sort();
    expect(statuses.filter((s) => s === 201).length).toBeGreaterThanOrEqual(1);
    expect(statuses.every((s) => s === 201 || s === 409)).toBe(true);
    const busy = results.find((r) => r.status === 409);
    if (busy) expect(await busy.json()).toMatchObject({ code: 'assistant_busy' });
    expect(((await (await call(1, `/conversations/${id}/messages`)).json()) as unknown[]).length).toBe(2);
    expect((await send(1, id, 'מקביל', key)).status).toBe(201);
    expect(engine.calls.length).toBe(1);
  });

  it('claim ישן (בקשה שקרסה) נלקח מחדש, וכשל במנוע משחרר את ה-claim', async () => {
    const { id } = await newConversation(1);
    const key = randomUUID();
    const c = new Client({ connectionString: url, options: `-c search_path=${schema}` });
    await c.connect();
    await c.query('INSERT INTO assistant_turn_claim ("conversationId", "clientMessageId", "userId", "claimedAt", "ownerToken") VALUES ($1, $2, 1, $3, $4)', [id, key, Date.now() - 10 * 60_000, randomUUID()]);
    expect((await send(1, id, 'אחרי קריסה', key)).status).toBe(201);
    const key2 = randomUUID();
    engine.fail = true;
    expect((await send(1, id, 'ייכשל', key2)).status).toBe(503);
    expect((await c.query('SELECT count(*)::int AS n FROM assistant_turn_claim WHERE "conversationId" = $1', [id])).rows[0].n).toBe(0);
    await c.end();
  });

  it('בקשה שה-claim שלה נלקח באמצע קריאה איטית למנוע לא שומרת תור (fence)', async () => {
    const { id } = await newConversation(1);
    const key = randomUUID();
    const c = new Client({ connectionString: url, options: `-c search_path=${schema}` });
    await c.connect();
    engine.delayMs = 400;
    const pending = send(1, id, 'איטי', key);
    await new Promise((r) => setTimeout(r, 150));
    await c.query('UPDATE assistant_turn_claim SET "ownerToken" = $1 WHERE "conversationId" = $2', [randomUUID(), id]);
    const res = await pending;
    engine.delayMs = 0;
    expect(res.status).toBe(409);
    expect(((await (await call(1, `/conversations/${id}/messages`)).json()) as unknown[]).length).toBe(0);
    await c.end();
  });

  it('כשל במנוע: 503, שום הודעה לא נשמרת, ואפשר לנסות שוב עם אותו מפתח', async () => {
    const { id } = await newConversation(1);
    const key = randomUUID();
    engine.fail = true;
    const bad = await send(1, id, 'ייכשל', key);
    expect(bad.status).toBe(503);
    expect(await bad.json()).toMatchObject({ code: 'assistant_failed' });
    expect(await (await call(1, `/conversations/${id}/messages`)).json()).toEqual([]);
    engine.fail = false;
    expect((await send(1, id, 'ייכשל', key)).status).toBe(201);
    expect(((await (await call(1, `/conversations/${id}/messages`)).json()) as unknown[]).length).toBe(2);
  });

  it('ההקשר שנשלח למנוע כולל את ההיסטוריה של אותה שיחה בלבד', async () => {
    const a = await newConversation(1);
    const b = await newConversation(1);
    await send(1, a.id, 'א1');
    await send(1, b.id, 'ב1');
    engine.calls = [];
    await send(1, a.id, 'א2');
    expect(engine.calls[0].map((m) => m.content)).toEqual(['א1', 'תשובה 1', 'א2']);
  });

  it('שיחה ריקה לא מופיעה ברשימה', async () => {
    const { id } = await newConversation(1);
    const list = (await (await call(1, '/conversations')).json()) as { id: number }[];
    expect(list.some((c) => c.id === id)).toBe(false);
  });

  it('בידוד בין משתמשים: אין קריאה, שליחה, שינוי שם או מחיקה של שיחה של אחר', async () => {
    const { id } = await newConversation(1);
    await send(1, id, 'פרטי');
    expect((await call(2, `/conversations/${id}/messages`)).status).toBe(404);
    expect((await send(2, id, 'חדירה')).status).toBe(404);
    expect((await call(2, `/conversations/${id}`, 'PATCH', { title: 'x' })).status).toBe(404);
    expect((await call(2, `/conversations/${id}`, 'DELETE')).status).toBe(404);
    expect(((await (await call(2, '/conversations')).json()) as { id: number }[]).some((c) => c.id === id)).toBe(false);
    expect(((await (await call(1, `/conversations/${id}/messages`)).json()) as unknown[]).length).toBe(2);
  });

  it('שינוי שם ומחיקה מוחקים גם את ההודעות', async () => {
    const { id } = await newConversation(1);
    await send(1, id, 'למחוק');
    expect((await call(1, `/conversations/${id}`, 'PATCH', { title: 'שם חדש' })).status).toBe(204);
    expect(((await (await call(1, '/conversations')).json()) as { id: number; title: string }[]).find((c) => c.id === id)?.title).toBe('שם חדש');
    expect((await call(1, `/conversations/${id}`, 'DELETE')).status).toBe(204);
    expect((await call(1, `/conversations/${id}/messages`)).status).toBe(404);
    const c = new Client({ connectionString: url, options: `-c search_path=${schema}` });
    await c.connect();
    expect((await c.query('SELECT count(*)::int AS n FROM assistant_message WHERE "conversationId" = $1', [id])).rows[0].n).toBe(0);
    await c.end();
  });

  it('קלט לא תקין נדחה', async () => {
    const { id } = await newConversation(1);
    expect((await call(1, `/conversations/${id}/messages`, 'POST', { clientMessageId: 'לא-uuid', content: 'x' })).status).toBe(400);
    expect((await send(1, id, '   ')).status).toBe(400);
    expect((await send(1, id, 'א'.repeat(2001))).status).toBe(400);
    expect((await call(1, '/conversations/abc/messages')).status).toBe(400);
    expect(await (await call(1, `/conversations/${id}/messages`)).json()).toEqual([]);
  });

  it('התשובה המוצגת נשמרת כפי שהיא, והמודל מקבל בהמשך רק את הגרסה עם הסימונים (ושורה ישנה בלי גרסה מוחלפת בסימון)', async () => {
    const { id } = await newConversation(1);
    expect((await send(1, id, 'הצג מלאי')).status).toBe(201);
    const shown = (await (await call(1, `/conversations/${id}/messages`)).json()) as { role: string; content: string }[];
    expect(shown.map((m) => m.content)).toEqual(['הצג מלאי', 'מלאי: 550']);
    engine.calls.length = 0;
    expect((await send(1, id, 'ועכשיו?')).status).toBe(201);
    expect(engine.calls[0]).toEqual([{ role: 'user', content: 'הצג מלאי' }, { role: 'assistant', content: 'הנה [inventory.table]' }, { role: 'user', content: 'ועכשיו?' }]);
    expect(JSON.stringify(engine.calls[0])).not.toContain('550');
    await app.get(DataSource).query(`UPDATE assistant_message SET "providerContent" = NULL WHERE "conversationId" = $1 AND role = 'assistant'`, [id]);
    engine.calls.length = 0;
    expect((await send(1, id, 'עוד אחת')).status).toBe(201);
    expect(engine.calls[0][1]).toEqual({ role: 'assistant', content: '[תשובה קודמת]' });
  });
});
