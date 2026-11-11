import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { InventoryController } from './inventory.controller';
import { InventoryService } from './inventory.service';

/** בדיקות אבטחה שנכתבו מכללים ("קלט לא תקין נדחה"), לא מהקוד. */
describe('GET /inventory - ולידציית קלט', () => {
  let app: INestApplication;
  let base: string;

  beforeAll(async () => {
    const mod = await Test.createTestingModule({
      controllers: [InventoryController],
      providers: [InventoryService],
    }).compile();
    app = mod.createNestApplication();
    await app.listen(0);
    base = await app.getUrl();
  });
  afterAll(() => app.close());

  it('ללא seasonId מחזיר את מלאי עונה 1', async () => {
    const res = await fetch(`${base}/inventory`);
    expect(res.status).toBe(200);
    expect((await res.json()).length).toBe(6);
  });

  it('GET /seasons מחזיר את רשימת העונות', async () => {
    const res = await fetch(`${base}/seasons`);
    expect(res.status).toBe(200);
    expect((await res.json()).length).toBe(2);
  });

  it.each(['abc', '-1', '0', '1.5', '1;DROP TABLE box', "1' OR '1'='1", '99999999999', ''])(
    'דוחה seasonId לא תקין: %s',
    async (bad) => {
      const res = await fetch(`${base}/inventory?seasonId=${encodeURIComponent(bad)}`);
      expect(res.status).toBe(400);
    }
  );

  it('הודעת שגיאה לא חושפת פרטים פנימיים', async () => {
    const res = await fetch(`${base}/inventory?seasonId=abc`);
    const text = await res.text();
    expect(text).not.toMatch(/stack|node_modules|at \w+/i);
  });
});
