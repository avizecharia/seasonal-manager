import { buildDataSourceOptions } from './data-source';

describe('buildDataSourceOptions', () => {
  it('נכשל בהודעה ברורה בלי הגדרת מסד (אין ברירות מחדל עם סיסמה)', () => {
    expect(() => buildDataSourceOptions({})).toThrow(/DATABASE_URL/);
  });
  it('משתמש ב-DATABASE_URL', () => {
    const o = buildDataSourceOptions({ DATABASE_URL: 'postgres://u:p@localhost:5432/db' }) as { url?: string };
    expect(o.url).toBe('postgres://u:p@localhost:5432/db');
  });
  it('Neon מקבל SSL עם אימות תעודה', () => {
    const o = buildDataSourceOptions({ DATABASE_URL: 'postgres://u:p@ep-x.neon.tech/db?sslmode=require' }) as { ssl?: unknown };
    expect(o.ssl).toEqual({ rejectUnauthorized: true });
  });
  it('לא מריץ synchronize (רק מיגרציות)', () => {
    expect(buildDataSourceOptions({ DB_HOST: 'h' }).synchronize).toBe(false);
  });
});
