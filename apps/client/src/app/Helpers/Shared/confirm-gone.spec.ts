import { confirmGone, getJson } from '@seasonal-manager/client-utils';

const mockFetch = (status: number) => {
  globalThis.fetch = vi.fn(async () => new Response('{}', { status })) as unknown as typeof fetch;
};

describe('confirmGone', () => {
  it('מחזיר true רק כשבדיקת הרשומה עצמה נכשלת ב-404', async () => {
    mockFetch(404);
    expect(await confirmGone(() => getJson('/api/customers/9/delete-preview'))).toBe(true);
  });

  it('מחזיר false כשהרשומה קיימת - ה-404 המקורי לא הוכחת מחיקה', async () => {
    mockFetch(200);
    expect(await confirmGone(() => getJson('/api/customers/9/delete-preview'))).toBe(false);
  });

  it('מחזיר false על שגיאת שרת רגילה - נשארת אפשרות נסה שוב', async () => {
    mockFetch(500);
    expect(await confirmGone(() => getJson('/api/customers/9/delete-preview'))).toBe(false);
  });

  it('מחזיר false על ניתוק רשת', async () => {
    globalThis.fetch = vi.fn(async () => { throw new TypeError('Failed to fetch'); }) as unknown as typeof fetch;
    expect(await confirmGone(() => getJson('/api/customers/9/delete-preview'))).toBe(false);
  });
});
