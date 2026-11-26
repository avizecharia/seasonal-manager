import { readSession, signSession, trustedClientIp } from '../Auth/Helpers/Auth.helpers';
import { createHmac } from 'crypto';
import type { Request } from 'express';

const KEY = 'helper-spec-secret-helper-spec-secret-1234';
const sign = (payload: string) => createHmac('sha256', KEY).update(payload).digest('base64url');
const mint = (claims: Record<string, unknown>) => {
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return `${payload}.${sign(payload)}`;
};
const fakeReq = (headers: Record<string, string>, socketIp = '203.0.113.9') =>
  ({ headers, socket: { remoteAddress: socketIp }, ip: socketIp }) as unknown as Request;

describe('session cookie and client-IP trust boundaries', () => {
  beforeEach(() => {
    process.env['AUTH_SECRET'] = KEY;
    delete process.env['TRUSTED_CLIENT_IP_HEADER'];
  });
  afterEach(() => delete process.env['TRUSTED_CLIENT_IP_HEADER']);

  it('עוגייה חתומה בלי תוקף או עם תוקף לא מספרי נדחית', () => {
    const future = Math.floor(Date.now() / 1000) + 3600;
    expect(readSession(mint({ uid: 5, iat: Date.now() }))).toBeNull(); // missing exp
    expect(readSession(mint({ uid: 5, exp: 'never', iat: Date.now() }))).toBeNull(); // non-numeric exp
    expect(readSession(mint({ uid: 5, exp: Number.NaN, iat: Date.now() }))).toBeNull(); // non-finite exp
    expect(readSession(mint({ uid: 5, exp: future - 7200, iat: Date.now() }))).toBeNull(); // expired
    const ok = readSession(mint({ uid: 5, exp: future, iat: 1234 }));
    expect(ok).toEqual({ userId: 5, iat: 1234 });
    // iat-less cookies from before the fence stay readable (migration compatibility).
    expect(readSession(mint({ uid: 5, exp: future }))).toEqual({ userId: 5, iat: null });
  });

  it('signSession משלב iat ועובר את כל הבדיקות', () => {
    const token = signSession(7);
    const read = readSession(token);
    expect(read?.userId).toBe(7);
    expect(read?.iat).toBeGreaterThan(0);
  });

  it('ללא תצורת ingress מאומתת: כותרות שהלקוח שולח מתעלמות, כולל שמות של ספקי אירוח', () => {
    const req = fakeReq({ 'x-nf-client-connection-ip': '198.51.100.1', 'x-real-ip': '198.51.100.2', 'x-forwarded-for': '198.51.100.3' });
    expect(trustedClientIp(req)).toBe('203.0.113.9');
  });

  it('עם תצורת ingress מאומתת: הכותרת המוגדרת מכובדת, וחסרה - נפילה לסוקט', () => {
    process.env['TRUSTED_CLIENT_IP_HEADER'] = 'x-nf-client-connection-ip';
    expect(trustedClientIp(fakeReq({ 'x-nf-client-connection-ip': '198.51.100.1' }))).toBe('198.51.100.1');
    // Header absent: fall back to the socket, never to another client-sent header.
    expect(trustedClientIp(fakeReq({ 'x-forwarded-for': '198.51.100.3' }))).toBe('203.0.113.9');
    // A different host with a different edge configures its own header; the Netlify name is ignored there.
    process.env['TRUSTED_CLIENT_IP_HEADER'] = 'x-real-ip';
    expect(trustedClientIp(fakeReq({ 'x-nf-client-connection-ip': '198.51.100.1', 'x-real-ip': '198.51.100.2' }))).toBe('198.51.100.2');
  });
});
