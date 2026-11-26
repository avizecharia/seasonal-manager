import http from 'http';
import { AddressInfo } from 'net';
import { exchangeLegacySession, introspectRemote, proxyAuthCall } from '../Auth/Helpers/Auth.helpers';

/** Cold-start recovery: 8s timeout + one retry on no-response, only for provably safe calls. */
describe('securityFetch cold-start recovery', () => {
  let server: http.Server;
  let base: string;
  let hits: number;
  let behavior: (req: http.IncomingMessage, res: http.ServerResponse, hit: number) => void;
  const sockets = new Set<import('net').Socket>();

  beforeAll(async () => {
    server = http.createServer((req, res) => behavior(req, res, ++hits));
    server.on('connection', (s) => sockets.add(s));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    process.env['SECURITY_API_URL'] = base;
    process.env['SECURITY_INTERNAL_KEY'] = 'test-key';
  });

  afterAll(async () => {
    for (const s of sockets) s.destroy();
    await new Promise((resolve) => server.close(resolve));
    delete process.env['SECURITY_API_URL'];
    delete process.env['SECURITY_INTERNAL_KEY'];
  });

  beforeEach(() => {
    hits = 0;
  });

  it('waits out a slow (cold-boot) first response instead of failing at 2.5s', async () => {
    behavior = (_req, res) => setTimeout(() => { res.writeHead(401).end('{}'); }, 4000);
    const started = Date.now();
    await expect(introspectRemote('x'.repeat(32))).resolves.toBeNull(); // 401 -> unknown token
    expect(Date.now() - started).toBeGreaterThanOrEqual(3900);
    expect(hits).toBe(1); // answered inside the 8s window: no retry needed
  }, 15000);

  it('retries once when the first attempt gets no response (cold boot past the timeout)', async () => {
    behavior = (_req, res, hit) => {
      if (hit === 1) return; // first attempt hangs past the 8s abort
      res.writeHead(401).end('{}');
    };
    await expect(introspectRemote('x'.repeat(32))).resolves.toBeNull();
    expect(hits).toBe(2);
  }, 25000);

  it('converges exchange the same way (recorded legacy row replays as reused)', async () => {
    behavior = (_req, res, hit) => {
      if (hit === 1) return;
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ reused: true, user: { email: 'a@b.c' } }));
    };
    // Exchange results carry the full identity contract: role/mustChangePassword default in when the service omits them.
    await expect(exchangeLegacySession(2, 'legacy-token')).resolves.toEqual({ kind: 'reused', email: 'a@b.c', role: 'user', mustChangePassword: false });
    expect(hits).toBe(2);
  }, 25000);

  it('never retries browser passthrough calls server-side (a 503 may follow a committed write)', async () => {
    behavior = () => undefined; // every attempt hangs
    await expect(proxyAuthCall('login', { body: {} })).rejects.toThrow();
    expect(hits).toBe(1);
  }, 15000);

  it('fails closed fast when the service is unreachable, with no retry for passthrough', async () => {
    process.env['SECURITY_API_URL'] = 'http://127.0.0.1:1';
    await expect(proxyAuthCall('me', {})).rejects.toThrow();
    process.env['SECURITY_API_URL'] = base;
  });

  it('forgot-password waits past the 8 s default (the security service holds the request for its fixed delivery window), still with no server-side retry', async () => {
    behavior = (_req, res) => setTimeout(() => { res.writeHead(204).end(); }, 9000);
    const started = Date.now();
    await expect(proxyAuthCall('forgot-password', { body: { email: 'a@b.c' } })).resolves.toMatchObject({ status: 204 });
    expect(Date.now() - started).toBeGreaterThanOrEqual(8900);
    expect(hits).toBe(1);
  }, 20000);

  it('login keeps the 8 s limit: a 9 s answer is abandoned (the new timeout is forgot-password only)', async () => {
    behavior = (_req, res) => setTimeout(() => { try { res.writeHead(200).end('{}'); } catch { /* aborted */ } }, 9000);
    await expect(proxyAuthCall('login', { body: {} })).rejects.toThrow();
    expect(hits).toBe(1);
  }, 20000);
});
