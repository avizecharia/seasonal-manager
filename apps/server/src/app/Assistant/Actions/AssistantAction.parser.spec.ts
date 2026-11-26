import type { DataSource } from 'typeorm';
import { approveClosingSchema, createCustomerSchema, createPaymentSchema, createProductSchema, createPurchaseSchema, createSaleSchema, createSupplierPaymentSchema, JOI_OPTIONS } from '@seasonal-manager/shared-types';
import { AssistantActionParser } from './AssistantAction.parser';
import { localCatalogCandidate } from './AssistantAction.local-candidate';
import { mutationVerbPattern } from './AssistantAction.consumption';

const D = Date.UTC(2026, 10, 21);
function ds(over: Record<string, unknown[]> = {}): DataSource {
  const data: Record<string, any[]> = {
    SeasonEntity: [{ id: 5, userId: 1, categoryId: 9, name: 'ארבעת המינים 2026' }],
    CustomerEntity: [
      { id: 1, userId: 1, name: 'משה כהן' }, { id: 2, userId: 1, name: 'דוד לוי' }, { id: 3, userId: 1, name: 'משה לוי' },
      { id: 4, userId: 1, name: 'ישן', archivedAt: 1 },
    ],
    SupplierEntity: [{ id: 10, userId: 1, name: 'אברהם' }, { id: 11, userId: 1, name: 'משה כהן' }],
    ProductEntity: [{ id: 20, userId: 1, categoryId: 9, supplierId: 10, name: 'אתרוג' }, { id: 21, userId: 1, categoryId: 9, supplierId: 10, name: 'לולב' }],
    SaleEntity: [
      { id: 30, userId: 1, seasonId: 5, transactionId: 'a', customerId: 2, status: 'draft', pickedUp: false, quantity: 1 },
      { id: 31, userId: 1, seasonId: 5, transactionId: 'a', customerId: 2, status: 'draft', pickedUp: false, quantity: 1 },
    ],
    BoxEntity: [
      { id: 100, userId: 1, seasonId: 5, productId: 20, itemCount: 50 }, { id: 101, userId: 1, seasonId: 5, productId: 20, itemCount: 50 },
      { id: 102, userId: 1, seasonId: 5, productId: 20, itemCount: 50 }, { id: 103, userId: 1, seasonId: 5, productId: 20, itemCount: 50 },
      { id: 104, userId: 1, seasonId: 5, productId: 20, itemCount: 50 }, { id: 105, userId: 1, seasonId: 5, productId: 20, itemCount: 50, closedAs: 'spoiled' },
      { id: 110, userId: 1, seasonId: 5, productId: 21, itemCount: 30 }, { id: 111, userId: 1, seasonId: 5, productId: 21, itemCount: 30 }, { id: 112, userId: 1, seasonId: 5, productId: 21, itemCount: 30 },
    ],
    PurchaseEntity: [{ id: 16, userId: 1, seasonId: 5, supplierId: 10, status: 'draft' }],
    PaymentEntity: [
      { id: 40, userId: 1, seasonId: 5, method: 'check', customerId: 2, amount: 500, dueDate: D },
      { id: 41, userId: 1, seasonId: 5, method: 'check', customerId: 1, amount: 300, dueDate: D },
    ],
    ...over,
  };
  return { getRepository: (cls: { name: string }) => ({
    find: async ({ where }: any) => (data[cls.name] ?? []).filter((r) => Object.entries(where).every(([k, v]) => r[k] === v)),
    findOne: async ({ where }: any) => (data[cls.name] ?? []).find((r) => Object.entries(where).every(([k, v]) => r[k] === v)) ?? null,
  }) } as unknown as DataSource;
}
const p = () => new AssistantActionParser(ds());
const run = (t: string, season: number | undefined = 5, prev?: any) => p().interpret(t, season, 1, 1, prev);

describe('alignment with the real domain Joi schemas', () => {
  const ok = (schema: any, v: unknown) => { const r = schema.validate(v, JOI_OPTIONS); expect(r.error?.message).toBeUndefined(); };
  it('פלט ההצעות עובר את סכמות ה-API הקיימות', async () => {
    const one = async (t: string) => (await run(t)).actions![0].input;
    ok(createSaleSchema, await one('הזמנה פעילה לדוד לוי: 2 קרטונים אתרוג ב-100 ש"ח לקרטון, 1 קרטונים לולב'));
    ok(createSaleSchema, await one('מכרתי במקום לדוד לוי 1 קרטונים אתרוג'));
    ok(createPurchaseSchema, await one('רכישה מאברהם כטיוטה 10 קרטונים אתרוג 50 בקרטון ב-2 ש"ח ליחידה'));
    ok(createPurchaseSchema, await one('רכישה בקונסיגנציה מאברהם פעילה 10% 4 קרטונים לולב 30 בקרטון'));
    ok(createPaymentSchema, await one('קיבלתי מדוד לוי צ\'ק על 500 ש"ח לפירעון 15/12/2026'));
    ok(createPaymentSchema, await one('דוד לוי שילם 250 שקל במזומן'));
    ok(createSupplierPaymentSchema, await one('שילמתי לספק אברהם 1000 שקל במזומן'));
    ok(approveClosingSchema, await one('סגור את העונה'));
    ok(createProductSchema, await one('הוסף מוצר בשם הדס מחיר 12 אצל אברהם'));
    ok(createCustomerSchema, await one('הוסף לקוח בשם יוסי ברק טלפון 050-1234567'));
  });
  it('בחירת הקרטונים בהזמנה מתעלמת מקרטונים שנמכרו (לא טיוטה) או נסגרו, ומתעלמת מטיוטות', async () => {
    const d = ds({ SaleEntity: [{ id: 1, userId: 1, seasonId: 5, transactionId: 'x', customerId: 2, status: 'active', pickedUp: false, boxId: 100, quantity: 1 }, { id: 2, userId: 1, seasonId: 5, transactionId: 'y', customerId: 2, status: 'draft', pickedUp: false, boxId: 101, quantity: 1 }] });
    const r = await new AssistantActionParser(d).interpret('הזמנה פעילה לדוד לוי 2 קרטונים אתרוג', 5, 1, 1);
    expect((r.actions![0].input!.lines as any[]).map((l) => l.boxId)).toEqual([101, 102]);
    const c = await new AssistantActionParser(d).interpret('סגור את העונה', 5, 1, 1);
    expect((c.actions![0].input as any).boxIds).toEqual([102, 103, 104, 110, 111, 112]);
  });
});

describe('AssistantAction.parser', () => {
  it('מציע יצירת לקוח עם פרטים ולא שומר', async () => {
    const r = await run('הוסף לקוח חדש בשם יוסי ברק טלפון 050-1234567 מייל y@x.com');
    expect(r.actions).toEqual([{ kind: 'customer.create', ref: 'c1', input: { name: 'יוסי ברק', email: 'y@x.com', phone: '050-1234567' } }]);
    expect(r.reply).toContain('שום דבר עוד לא נשמר');
  });
  it('שם כפול מתבקש הבהרה', async () => {
    const r = await run('הוסף לקוח בשם דוד לוי');
    expect(r.actions).toBeUndefined();
    expect(r.reply).toContain('כבר קיים');
  });
  it('שם דו-משמעי (שני לקוחות משה) מבקש הבהרה, לא מנחש', async () => {
    const r = await run('מחק את הלקוח משה');
    expect(r.actions).toBeUndefined();
  });
  it('שם שמתאים ללקוח ולספק בלי ציון סוג דורש הבהרה', async () => {
    const r = await run('מחק את משה כהן');
    expect(r.actions).toBeUndefined();
    expect(r.reply).toContain('יותר מסוג אחד');
    const ok = await run('מחק את הספק משה כהן');
    expect(ok.actions).toEqual([{ kind: 'supplier.remove', targetId: 11 }]);
  });
  it('עדכון טלפון ולקוח לא קיים', async () => {
    expect((await run('עדכן את הטלפון של דוד לוי ל-052-7654321')).actions).toEqual([{ kind: 'customer.update', targetId: 2, input: { phone: '052-7654321' } }]);
    expect((await run('מחק את הלקוח אליהו')).actions).toBeUndefined();
  });
  it('שחזור מארכיון רק לרשומה בארכיון', async () => {
    expect((await run('שחזר את הלקוח ישן')).actions).toEqual([{ kind: 'customer.restore', targetId: 4 }]);
  });
  it('ספק חדש ומוצר שלו בקבוצה אחת עם הפניה מקומית', async () => {
    const r = await run('הוסף ספק בשם שמעון ; הוסף מוצר בשם הדס מחיר 12 אצל שמעון');
    expect(r.actions?.[0]).toMatchObject({ kind: 'supplier.create', ref: 's1' });
    expect(r.actions?.[1]).toMatchObject({ kind: 'product.create', input: { supplierId: { $ref: 's1' }, basePrice: 12, seasonId: 5 } });
  });
  it('מוצר בלי מחיר מבקש מחיר', async () => {
    const r = await run('הוסף מוצר בשם הדס אצל אברהם');
    expect(r.actions).toBeUndefined();
    expect(r.reply).toContain('מחיר');
  });
  it('הזמנה: דורשת סטטוס, כמות, ומחיר רק כשנאמר', async () => {
    expect((await run('הזמנה לדוד לוי 5 אתרוג')).reply).toContain('טיוטה');
    const r = await run('הזמנה פעילה לדוד לוי: 5 קרטונים אתרוג ב-100 ש"ח לקרטון, 3 קרטונים לולב');
    expect(r.actions?.[0].input).toEqual({ seasonId: 5, customerId: 2, mode: 'pre_order', status: 'active', lines: [100, 101, 102, 103, 104].map((boxId) => ({ boxId, overrideBoxPrice: 100 })).concat([110, 111, 112].map((boxId) => ({ boxId } as any))) });
    expect((await run('הזמנה פעילה לדוד לוי 6 קרטונים אתרוג')).reply).toContain('5 קרטונים בלבד');
  });
  it('מחיר בלי יחידה מבקש הבהרה', async () => {
    expect((await run('הזמנה פעילה לדוד לוי 5 קרטונים אתרוג ב-100 ש"ח')).actions).toBeUndefined();
  });
  it('רכישה מחייבת יחידות בקרטון, מחיר וסטטוס', async () => {
    expect((await run('רכישה מאברהם פעילה 10 קרטונים אתרוג')).reply).toContain('בקרטון');
    const r = await run('רכישה מאברהם כטיוטה 10 קרטונים אתרוג 50 בקרטון ב-2 ש"ח ליחידה');
    expect(r.actions?.[0].input).toEqual({ seasonId: 5, supplierId: 10, type: 'regular', status: 'draft', lines: [{ productId: 20, boxCount: 10, itemsPerBox: 50, unitCost: 2 }] });
  });
  it('תשלום מלקוח: שיטה חובה, צ\'ק דורש תאריך פירעון', async () => {
    expect((await run('דוד לוי שילם 500 שקל')).reply).toContain('באיזו שיטה');
    expect((await run('קיבלתי מדוד לוי צ\'ק על 500 ש"ח')).reply).toContain('תאריך');
    const r = await run('קיבלתי מדוד לוי צ\'ק על 500 ש"ח לפירעון 15/12/2026');
    expect(r.actions?.[0]).toMatchObject({ kind: 'payment.customer', input: { customerId: 2, method: 'check', amount: 500, dueDate: Date.UTC(2026, 11, 15), seasonId: 5 } });
  });
  it('תשלום לספק', async () => {
    const r = await run('שילמתי לספק אברהם 1000 שקל במזומן');
    expect(r.actions?.[0]).toMatchObject({ kind: 'payment.supplier', input: { supplierId: 10, amount: 1000, method: 'cash' } });
  });
  it('פירעון צ\'ק לפי לקוח, ואי-בהירות', async () => {
    expect((await run('תפרע את הצ\'ק של דוד לוי')).actions).toEqual([{ kind: 'check.redeem', targetId: 40 }]);
    expect((await run('פירעון צ\'ק')).actions).toBeUndefined();
  });
  it('ביטול והפעלת הזמנה לפי לקוח, רכישה לפי מספר', async () => {
    expect((await run('בטל את ההזמנה של דוד לוי')).actions).toEqual([{ kind: 'order.cancel', targetId: 30 }]);
    expect((await run('הפעל רכישה 16')).actions).toEqual([{ kind: 'purchase.activate', targetId: 16 }]);
    expect((await run('הפעל רכישה 99')).actions).toBeUndefined();
  });
  it('סגירת עונה דורשת עונה ידועה', async () => {
    expect((await run('סגור את העונה')).actions).toEqual([{ kind: 'season.close', input: { seasonId: 5, boxIds: [100, 101, 102, 103, 104, 110, 111, 112] } }]);
    expect((await p().interpret('סגור את העונה', undefined, 1, 1)).actions).toBeUndefined();
  });
  it('בידוד: עונה של משתמש אחר לא נטענת', async () => {
    expect((await p().interpret('הזמנה פעילה לדוד לוי 5 קרטונים אתרוג', 5, 2, 1)).actions).toBeUndefined();
  });
  it('חלק נתמך וחלק לא: אין פעולות בכלל', async () => {
    const r = await run('הוסף לקוח בשם יוסי ברק ; תעשה לי קפה');
    expect(r.actions).toBeUndefined();
    expect(r.status).toBe('unsupported');
  });
  it('בקשה חלקית נשמרת דרך pending גם בלי previousActions', async () => {
    const a = await run('דוד לוי שילם 500 שקל');
    expect(a.status).toBe('clarification');
    expect(a.pending).toBe('דוד לוי שילם 500 שקל');
    const b = await p().interpret('במזומן', 5, 1, 1, undefined, a.pending);
    expect(b.status).toBe('recognized');
    expect(b.actions?.[0]).toMatchObject({ kind: 'payment.customer', input: { customerId: 2, amount: 500, method: 'cash' } });
  });
  it('הודעה לא מובנת לא מייצרת פעולה', async () => {
    const r = await run('מה מזג האוויר');
    expect(r.actions).toBeUndefined();
  });

  describe('followUp (previousActions)', () => {
    const pay = { kind: 'payment.customer', input: { seasonId: 5, customerId: 2, method: 'cash', amount: 500, paidAt: D } } as const;
    it('תיקון סכום משנה רק את הסכום ושומר שאר שדות', async () => {
      const r = await run('לא, הסכום הוא 600 שקל', 5, [pay]);
      expect(r.actions?.[0].input).toEqual({ ...pay.input, amount: 600 });
      expect(r.reply).toContain('לא נשמר');
    });
    it('"כן" לא מאשר ולא שומר, ההצעה זהה', async () => {
      const r = await run('כן', 5, [pay]);
      expect(r.actions).toEqual([pay]);
      expect(r.reply).toContain('כפתור');
    });
    it('ביטול מרוקן את ההצעה', async () => {
      expect((await run('בטל', 5, [pay])).actions).toEqual([]);
    });
    it('שינוי שיטה לצ\'ק דורש תאריך ולא ממציא', async () => {
      const r = await run('תשנה לצ\'ק', 5, [pay]);
      expect(r.reply).toContain('תאריך');
      expect(r.actions).toEqual([pay]);
    });
    it('כמה פעולות עם אותו שדה: שואל במי לשנות', async () => {
      const pay2 = { ...pay, input: { ...pay.input, customerId: 1 } };
      const r = await run('הסכום 700 שקל', 5, [pay, pay2]);
      expect(r.reply).toContain('באיזו מהן');
      expect(r.actions).toEqual([pay, pay2]);
      const ok = await run('הסכום של דוד לוי 700 שקל', 5, [pay, pay2]);
      expect(ok.actions?.[0].input?.amount).toBe(700);
      expect(ok.actions?.[1].input?.amount).toBe(500);
    });
    it('כמות בהזמנה (קרטונים מהמלאי) לא מתוקנת בשקט', async () => {
      const order = { kind: 'order.create', input: { seasonId: 5, customerId: 2, mode: 'pre_order', status: 'active', lines: [{ boxId: 100 }] } } as const;
      const r = await run('אתרוג 8 קרטונים', 5, [order]);
      expect(r.actions).toEqual([order]);
      expect(r.status).toBe('clarification');
    });
    it('כמות ברכישה מתוקנת לשורה הנכונה', async () => {
      const pur = { kind: 'purchase.create', input: { seasonId: 5, supplierId: 10, type: 'regular', status: 'draft', lines: [{ productId: 20, boxCount: 10, itemsPerBox: 50, unitCost: 2 }, { productId: 21, boxCount: 4, itemsPerBox: 30, unitCost: 3 }] } } as const;
      const r = await run('אתרוג 8 קרטונים', 5, [pur]);
      expect((r.actions![0].input!.lines as any[])).toEqual([{ productId: 20, boxCount: 8, itemsPerBox: 50, unitCost: 2 }, { productId: 21, boxCount: 4, itemsPerBox: 30, unitCost: 3 }]);
      expect((await run('8 קרטונים', 5, [pur])).reply).toContain('באיזה מוצר');
    });
    it('בקשה חדשה לגמרי מפורשת כחדשה', async () => {
      const r = await run('פירעון צ\'ק של דוד לוי', 5, [pay]);
      expect(r.actions).toEqual([{ kind: 'check.redeem', targetId: 40 }]);
    });
  });
 it('does not consume one field correction from a mixed unsupported group',async()=>{const prior=[{kind:'supplier.create',input:{name:'דמה'}}] as any;const out=await run('מייל changed@example.invalid ; תעשה לי קפה',5,prior);expect(out.actions).toBeUndefined();expect(out.status).not.toBe('recognized');});

 it('does not treat a new explicit create with email as a correction of previous supplier',async()=>{const out=await run('הוסף לקוח בשם לקוח חדש מייל fresh@example.invalid',5,[{kind:'supplier.create',input:{name:'ספק ישן'}}]);expect(out.actions).toMatchObject([{kind:'customer.create',input:{name:'לקוח חדש',email:'fresh@example.invalid'}}]);});

 it('מכירה במקום ובהקפה נפרדות מהזמנה ומכרטיס אשראי, ללא תשלום אוטומטי',async()=>{
  const spot=await run('מכרתי במקום לדוד לוי 2 קרטונים אתרוג ב-90 ש"ח לקרטון');expect(spot.actions?.[0]).toMatchObject({kind:'sale.create',input:{mode:'on_spot'}});expect(spot.actions?.[0].input).not.toHaveProperty('status');expect(spot.actions).toHaveLength(1);
  const credit=await run('מכירה בהקפה לדוד לוי 1 קרטונים לולב');expect(credit.actions?.[0]).toMatchObject({kind:'sale.create',input:{mode:'on_credit'}});expect(credit.actions?.[0].input).not.toHaveProperty('status');expect(credit.actions).toHaveLength(1);
  const card=await run('מכרתי לדוד לוי 1 קרטונים לולב באשראי');expect(card.actions).toBeUndefined();expect(card.status).toBe('clarification');
 });
});

describe('quoted names and bounded comma continuations',()=>{
 it('binds full quoted known names with comma-separated own quantity',async()=>{
  const r=await run('צור מכירה במקום ללקוח בשם "דוד לוי" עבור מוצר בשם "לולב", 1 קרטון');expect(r.actions).toMatchObject([{kind:'sale.create',input:{customerId:2,mode:'on_spot',lines:[{boxId:110}]}}]);
 });
 it('accepts only recognized packing/price continuations for purchase',async()=>{
  const r=await run('צור רכישה רגילה טיוטה מספק בשם "אברהם" עבור מוצר בשם "לולב", 2 קרטונים, 30 יחידות בארגז, מחיר 100 ש"ח לארגז');expect(r.actions).toMatchObject([{kind:'purchase.create',input:{supplierId:10,lines:[{productId:21,boxCount:2,itemsPerBox:30,boxPrice:100}]}}]);
 });
 it.each(['שלח הודעת וואטסאפ','תעשה לי קפה','1 קרטון ושלח הודעה','מחיר 100 לארגז ואז מחק הכל','מוצר לא קיים 1 קרטון','אתרוג 1 קרטון ושלח הודעה','אתרוג 1 קרטון תעשה קפה'])('does not merge unsupported continuation %s',async clause=>{
  const r=await run('צור מכירה במקום ללקוח בשם "דוד לוי" עבור מוצר בשם "לולב", 1 קרטון, '+clause);expect(r.actions).toBeUndefined();
 });
 it('drops earlier complete actions when a later comma clause is unsupported',async()=>{
  const r=await run('הוסף לקוח בשם יוסי חדש ; צור מכירה במקום ללקוח בשם "דוד לוי" עבור מוצר בשם "לולב", 1 קרטון, שלח הודעה');expect(r.actions).toBeUndefined();
 });
 it('preserves apostrophes inside real names and quote-enclosed commas',async()=>{
  const source=ds({CustomerEntity:[{id:8,userId:1,name:"ג'ורג' כהן"},{id:9,userId:1,name:'גורג כהן'}],ProductEntity:[{id:21,userId:1,categoryId:9,supplierId:10,name:'לולב, מיוחד'}]});
  const r=await new AssistantActionParser(source).interpret('צור מכירה במקום ללקוח בשם "ג\'ורג\' כהן" עבור מוצר בשם "לולב, מיוחד", 1 קרטון',5,1,1);expect(r.actions).toMatchObject([{kind:'sale.create',input:{customerId:8,lines:[{boxId:110}]}}]);
 });
 it('unclosed quotation or unknown comma product refuses the whole request',async()=>{
  expect((await run('מכירה במקום לדוד לוי של מוצר בשם "לולב, 1 קרטון')).actions).toBeUndefined();expect((await run('מכירה במקום לדוד לוי של לולב 1 קרטון, אתרוג לא מוכר 1 קרטון, פקודה לא מוכרת')).actions).toBeUndefined();
 });
});

it('comma packing or price alone cannot become the missing carton quantity',async()=>{
 for(const tail of ['30 יחידות בארגז','מחיר 100 ש"ח לארגז'])expect((await run('רכישה טיוטה מאברהם לולב, '+tail)).actions).toBeUndefined();
});

 describe('Jerusalem calendar integrity in the local parser',()=>{
  it.each([
   ['2026-11-21T21:59:59Z','2026-11-21'],['2026-11-21T22:00:00Z','2026-11-22'],
   ['2026-07-01T20:59:59Z','2026-07-01'],['2026-07-01T21:00:00Z','2026-07-02'],
   ['2026-12-31T22:30:00Z','2027-01-01'],
  ])('uses the Israel business day at %s',async(instant,day)=>{const clock=jest.spyOn(Date,'now').mockReturnValue(Date.parse(instant));try{const out=await run('דוד לוי שילם 50 שקל במזומן');expect(out.actions?.[0].input?.paidAt).toBe(Date.parse(day+'T00:00:00Z'));}finally{clock.mockRestore();}});
  it.each(['31/02/2027','29/02/2027','31/04/2027'])('does not normalize invalid correction date %s',async(date)=>{const previous:any={kind:'payment.customer',input:{seasonId:5,customerId:2,method:'cash',amount:50,paidAt:D}};const out=await run('תשנה לצק לתאריך '+date,5,[previous]);expect(out.status).toBe('clarification');expect(out.actions).toEqual([previous]);});
  it('uses the Jerusalem year when an explicit day/month omits its year',async()=>{const clock=jest.spyOn(Date,'now').mockReturnValue(Date.parse('2026-12-31T22:30:00Z'));try{const previous:any={kind:'payment.customer',input:{seasonId:5,customerId:2,method:'cash',amount:50,paidAt:D}};const out=await run('תשנה לצק לתאריך 1/1',5,[previous]);expect(out.actions?.[0].input?.dueDate).toBe(Date.UTC(2027,0,1));}finally{clock.mockRestore();}});
 });

describe('remove summaries stay neutral (the review card decides delete vs archive)', () => {
  it('customer, supplier and purchase removal never claim archiving', async () => {
    for (const t of ['מחק את הלקוח דוד לוי', 'מחק את הספק אברהם', 'מחק רכישה מספר 16']) {
      const r: any = await run(t);
      const s = JSON.stringify(r);
      expect(r.actions).toBeDefined();
      expect(s).not.toMatch(/ארכוב|ארכיון|מחיקת/);
      expect(s).toMatch(/הסרת/);
    }
  });
});

describe('new names keep the user letter case and reach the local candidate evidence check', () => {
  const reads: any = { listCustomers: async () => [], listSuppliers: async () => [], listProducts: async () => [], listSeasons: async () => [{ id: 5, name: 'ארבעת המינים 2026' }] };
  const cand = async (t: string) => { const r: any = await run(t); return { r, c: r.actions ? await localCatalogCandidate(r.actions, t, 1, reads) : null }; };
  it.each([
    ['הוסף לקוח בשם UIQA לקוח חדש', 'customer.create', 'UIQA לקוח חדש'],
    ['צור לקוח בשם "UIQA לקוח חדש"', 'customer.create', 'UIQA לקוח חדש'],
    ['הוסף ספק בשם UIQA ספק חדש', 'supplier.create', 'UIQA ספק חדש'],
    ['הוסף לקוח בשם Moshe Cohen', 'customer.create', 'Moshe Cohen'],
    ['הוסף לקוח בשם דוד כהן', 'customer.create', 'דוד כהן'],
    ['הוסף ספק בשם אברהם לוי', 'supplier.create', 'אברהם לוי'],
  ])('%s keeps the exact name and passes the evidence check', async (t, kind, name) => {
    const { r, c } = await cand(t);
    expect(r.actions?.[0]).toMatchObject({ kind, input: { name } });
    expect(c).not.toBeNull();
    expect(c?.[0].fields.find((f) => f.path === 'name')).toMatchObject({ value: name, evidence: name });
  });
  it('a supplier create still stops the name at a real field keyword', async () => {
    const { r } = await cand('הוסף ספק בשם Acme טלפון 0501234567');
    expect(r.actions?.[0].input).toMatchObject({ name: 'Acme', phone: '0501234567' });
  });
  it('business kinds are still refused by the local candidate boundary', async () => {
    const t = 'מחק רכישה מספר 16';
    const r: any = await run(t);
    expect(r.actions ? await localCatalogCandidate(r.actions, t, 1, reads) : null).toBeNull();
  });
});

describe('noun choice uses the first mentioned record type', () => {
  const sups = [{ id: 10, userId: 1, name: 'UIQA ספק Fresh Farm' }];
  const reads: any = { listCustomers: async () => [], listSuppliers: async () => [{ id: 10, name: 'UIQA ספק Fresh Farm' }], listProducts: async () => [], listSeasons: async () => [{ id: 5, name: 'ארבעת המינים 2026' }] };
  const go = async (t: string) => { const r: any = await new AssistantActionParser(ds({ SupplierEntity: sups })).interpret(t, 5, 1, 1); return { r, c: r.actions ? await localCatalogCandidate(r.actions, t, 1, reads) : null }; };
  it('product create naming a supplier whose name contains the word supplier stays a product create', async () => {
    const t = 'צור מוצר חדש UIQA Kiwi אצל UIQA ספק Fresh Farm מחיר 20 עלות 8';
    const { r, c } = await go(t);
    expect(r.actions.map((a: any) => a.kind)).toEqual(['product.create']);
    expect(r.actions[0].input).toMatchObject({ name: 'UIQA Kiwi', supplierId: 10, basePrice: 20, purchaseCost: 8 });
    expect(c).not.toBeNull();
  });
  it('supplier create and customer create still win when they are mentioned first', async () => {
    expect((await go('צור ספק חדש בשם UIQA ספק Green Farm')).r.actions[0].kind).toBe('supplier.create');
    expect((await go('צור לקוח חדש בשם UIQA ספק לקוח')).r.actions[0].kind).toBe('customer.create');
  });
  it('fails closed when the record type is not stated before a name that contains another type word', async () => {
    const r: any = (await go('הוסף את UIQA ספק Green Farm כלקוח')).r;
    expect(r.actions).toBeUndefined();
    expect(String(r.reply ?? r.ask ?? JSON.stringify(r))).toMatch(/לא ברור|סוג/);
  });
});

describe('record type is read from the clause, names are masked, ambiguity fails closed', () => {
  const data = {
    CustomerEntity: [{ id: 1, userId: 1, name: 'UIQA ספק Fresh Farm' }, { id: 2, userId: 1, name: 'דוד לוי' }],
    SupplierEntity: [{ id: 10, userId: 1, name: 'מוצרי לקוח בע"מ' }, { id: 11, userId: 1, name: 'אברהם' }],
  };
  const go = async (t: string) => (await new AssistantActionParser(ds(data)).interpret(t, 5, 1, 1)) as any;
  const closed = (r: any) => { expect(r.actions).toBeUndefined(); expect(r.pending).toBeUndefined(); expect(r.status).not.toBe('recognized'); expect(String(r.reply)).toMatch(/לא ברור|סוג/); };
  it.each([
    'הוסף את UIQA ספק כלקוח',
    'הוסף UIQA לקוח VIP כספק',
    'צור את UIQA לקוח ספק',
  ])('short lead-in with two type words asks and keeps no pending state: %s', async (t) => closed(await go(t)));
  it('quoted names and בשם names never choose the type', async () => {
    expect((await go('צור לקוח "UIQA ספק חדש"')).actions[0].kind).toBe('customer.create');
    expect((await go('צור לקוח חדש בשם UIQA מוצר ספק')).actions[0].kind).toBe('customer.create');
    expect((await go('צור ספק חדש בשם UIQA לקוח VIP')).actions[0].kind).toBe('supplier.create');
  });
  it('existing records whose names hold another type word are targeted by the stated type', async () => {
    const u = await go('עדכן את הלקוח UIQA ספק Fresh Farm טלפון 0501234567');
    expect(u.actions.map((a: any) => [a.kind, a.targetId])).toEqual([['customer.update', 1]]);
    const r = await go('מחק את הספק מוצרי לקוח בע"מ');
    expect(r.actions.map((a: any) => [a.kind, a.targetId])).toEqual([['supplier.remove', 10]]);
  });
  it('prefixed and plural forms and deliberate two-type phrasings keep working', async () => {
    expect((await go('הוסף מוצר חדש הדס אצל הספק אברהם מחיר 12')).actions[0].kind).toBe('product.create');
    expect((await go('הוסף מוצר חדש הדס אצל אברהם מחיר 12')).actions[0].kind).toBe('product.create');
    expect((await go('הוסף לקוח חדש בשם יוסי ברק ללקוחות')).actions[0].kind).toBe('customer.create');
  });
  it('existing cross-type names: update, remove and restore each target the stated type; unknown ones ask for quotes', async () => {
    const d = ds({
      CustomerEntity: [{ id: 1, userId: 1, name: 'UIQA ספק Fresh Farm' }, { id: 4, userId: 1, name: 'ארכיב ספק לקוח', archivedAt: 1 }],
      SupplierEntity: [{ id: 10, userId: 1, name: 'מוצרי לקוח בע"מ' }],
    });
    const g = async (t: string) => (await new AssistantActionParser(d).interpret(t, 5, 1, 1)) as any;
    expect((await g('עדכן את הלקוח UIQA ספק Fresh Farm טלפון 0501234567')).actions.map((a: any) => [a.kind, a.targetId])).toEqual([['customer.update', 1]]);
    expect((await g('מחק את הלקוח UIQA ספק Fresh Farm')).actions.map((a: any) => [a.kind, a.targetId])).toEqual([['customer.remove', 1]]);
    expect((await g('שחזר את הלקוח ארכיב ספק לקוח')).actions.map((a: any) => [a.kind, a.targetId])).toEqual([['customer.restore', 4]]);
    expect((await g('עדכן את הספק מוצרי לקוח בע"מ טלפון 0501234567')).actions.map((a: any) => [a.kind, a.targetId])).toEqual([['supplier.update', 10]]);
    const unknown = await g('מחק את הלקוח UIQA ספק Nobody');
    closed(unknown);
    expect((await g('מחק את הלקוח "UIQA ספק Nobody"')).status).not.toBe('recognized');
  });
  it('a marker word inside a name does not cut the lead or choose the type', async () => {
    expect((await go('צור לקוח חדש בשם משה אצל לקוח')).actions[0].kind).toBe('customer.create');
    expect((await go('צור מוצר חדש הדס אצל הספק אברהם מחיר 12')).actions[0].kind).toBe('product.create');
  });
  it('a message naming two types in the lead (known or unknown name) asks, with no actions and no pending', async () => {
    const d = ds({ CustomerEntity: [{ id: 1, userId: 1, name: 'דוד לוי' }] });
    for (const t of ['עדכן מחיר מוצר ללקוח דוד לוי', 'עדכן מחיר מוצר ללקוח אחר']) closed(await new AssistantActionParser(d).interpret(t, 5, 1, 1));
  });
  it('a name made only of a type word and a placeholder resolves to its own type or asks', async () => {
    const d = ds({ CustomerEntity: [{ id: 1, userId: 1, name: 'לקוח דמה' }], SupplierEntity: [{ id: 2, userId: 1, name: 'ספק דמה' }] });
    const g = async (t: string) => (await new AssistantActionParser(d).interpret(t, 5, 1, 1)) as any;
    expect((await g('מחק את ספק דמה')).actions.map((a: any) => [a.kind, a.targetId])).toEqual([['supplier.remove', 2]]);
    expect((await g('מחק את לקוח דמה')).actions.map((a: any) => [a.kind, a.targetId])).toEqual([['customer.remove', 1]]);
    expect((await g('עדכן ספק דמה טלפון 0501234567')).actions.map((a: any) => [a.kind, a.targetId])).toEqual([['supplier.update', 2]]);
    for (const t of ['מחק את ספק דמה', 'מחק את לקוח דמה', 'עדכן ספק דמה טלפון 0501234567']) expect((await g(t)).pending).toBeUndefined();
  });
  it('an ambiguity refusal does not leak into a later clarification, and a later clause cannot partly apply', async () => {
    const p = new AssistantActionParser(ds());
    closed(await p.interpret('הוסף את UIQA ספק כלקוח', 5, 1, 1));
    const miss: any = await p.interpret('הוסף לקוח', 5, 1, 1);
    expect(miss.status).toBe('clarification');
    expect(miss.pending).toBeDefined();
    closed(await new AssistantActionParser(ds()).interpret('צור לקוח חדש בשם דני; הוסף את UIQA ספק כלקוח', 5, 1, 1));
  });
  it('archive intent is never turned into a permanent-delete proposal and cancel verbs are not widened', async () => {
    const d = ds({ ProductEntity: [{ id: 14, userId: 1, categoryId: 9, supplierId: 10, name: 'UIQA ענבים' }, { id: 15, userId: 1, categoryId: 9, supplierId: 10, name: 'UIQA תפוח' }] });
    for (const t of ['ארכב את המוצר UIQA ענבים', 'ארכב את המוצר UIQA תפוח', 'תארכב את ההזמנה של דנה']) {
      const r: any = await new AssistantActionParser(d).interpret(t, 5, 1, 1);
      expect(r.actions).toBeUndefined();
      expect(r.pending).toBeUndefined();
    }
    expect(mutationVerbPattern('order.cancel').test('ארכב את ההזמנה של דנה')).toBe(false);
    expect(mutationVerbPattern('product.remove').test('ארכב את המוצר')).toBe(false);
  });
  it('marker inside a name keeps the exact name; ש prefix on a type word counts', async () => {
    const r: any = await new AssistantActionParser(ds()).interpret('צור לקוח חדש בשם משה אצל לקוח', 5, 1, 1);
    expect(r.actions[0].kind).toBe('customer.create');
    expect(r.actions[0].input.name).toBe('משה');
    closed(await new AssistantActionParser(ds()).interpret('הוסף את UIQA שלקוח כספק', 5, 1, 1));
  });
  it('the local boundary and the clarification pending state stay closed', async () => {
    const t = 'מחק רכישה מספר 16';
    const r: any = await go(t);
    const reads: any = { listCustomers: async () => [], listSuppliers: async () => [], listProducts: async () => [], listSeasons: async () => [] };
    expect(r.actions ? await localCatalogCandidate(r.actions, t, 1, reads) : null).toBeNull();
    const amb: any = await go('הוסף את UIQA ספק כלקוח');
    expect(amb.pending).toBeUndefined();
    const next: any = await new AssistantActionParser(ds()).interpret('צור לקוח חדש בשם דני כהן', 5, 1, 1);
    expect(next.actions[0].input.name).toBe('דני כהן');
  });
  it('the archive noun is also never a delete proposal; restore from archive and archive-named records still work', async () => {
    const d = ds({
      ProductEntity: [{ id: 14, userId: 1, categoryId: 9, supplierId: 10, name: 'UIQA ענבים' }, { id: 16, userId: 1, categoryId: 9, supplierId: 10, name: 'ארכיון ישן', archivedAt: 1 }, { id: 17, userId: 1, categoryId: 9, supplierId: 10, name: 'ארכיון חדש' }],
    });
    const g = async (t: string) => (await new AssistantActionParser(d).interpret(t, 5, 1, 1)) as any;
    for (const t of ['העבר את המוצר UIQA ענבים לארכיון', 'שלח את המוצר UIQA ענבים לארכיון', 'הסר את המוצר UIQA ענבים לארכיון', 'מחק את המוצר UIQA ענבים מהארכיון']) {
      const r = await g(t);
      expect(r.actions).toBeUndefined();
      expect(r.pending).toBeUndefined();
    }
    expect((await g('שחזר את המוצר ארכיון ישן מהארכיון')).actions.map((a: any) => [a.kind, a.targetId])).toEqual([['product.restore', 16]]);
    expect((await g('החזר מהארכיון את המוצר ארכיון ישן')).actions.map((a: any) => [a.kind, a.targetId])).toEqual([['product.restore', 16]]);
    expect((await g('מחק את המוצר ארכיון חדש')).actions.map((a: any) => [a.kind, a.targetId])).toEqual([['product.remove', 17]]);
    const u = await g('עדכן את המוצר ארכיון חדש מחיר 20');
    expect(u.actions.map((a: any) => [a.kind, a.targetId])).toEqual([['product.update', 17]]);
  });
  it('תחזיר מהארכיון restores, and a new record named with an archive word is created', async () => {
    const d = ds({ CustomerEntity: [{ id: 3, userId: 1, name: 'דנה', archivedAt: 1 }] });
    const g = async (t: string) => (await new AssistantActionParser(d).interpret(t, 5, 1, 1)) as any;
    expect((await g('תחזיר מהארכיון את הלקוח דנה')).actions.map((a: any) => [a.kind, a.targetId])).toEqual([['customer.restore', 3]]);
    const c = await g('הוסף לקוח בשם ארכיון');
    expect(c.actions.map((a: any) => [a.kind, a.input.name])).toEqual([['customer.create', 'ארכיון']]);
  });
  it('a pending question does not absorb a new independent request, but still takes bare answers', async () => {
    const d = ds({ SupplierEntity: [{ id: 2, userId: 1, name: 'ספק דמה' }] });
    const p = new AssistantActionParser(d);
    const ask: any = await p.interpret('הוסף לקוח', 5, 1, 1);
    expect(ask.status).toBe('clarification');
    const pend = ask.pending as string;
    const g = async (t: string) => (await p.interpret(t, 5, 1, 1, undefined, pend)) as any;
    expect((await g('דני כהן')).actions.map((a: any) => [a.kind, a.input.name])).toEqual([['customer.create', 'דני כהן']]);
    expect((await g('בשם דני כהן')).actions.map((a: any) => [a.kind, a.input.name])).toEqual([['customer.create', 'דני כהן']]);
    expect((await g('לקוח דמה')).actions.map((a: any) => [a.kind, a.input.name])).toEqual([['customer.create', 'לקוח דמה']]);
    expect((await g('ספק דמה')).actions.map((a: any) => [a.kind, a.input.name])).toEqual([['customer.create', 'ספק דמה']]);
    expect((await g('צור ספק חדש בשם UIQA ספק Green')).actions.map((a: any) => [a.kind, a.input.name])).toEqual([['supplier.create', 'UIQA ספק Green']]);
    const refused = await g('העבר את המוצר X לארכיון');
    expect(refused.actions).toBeUndefined();
    expect(refused.pending).toBeUndefined();
    expect(String(refused.reply)).toMatch(/ארכוב/);
    const again: any = await g('הוסף ספק');
    expect(again.status).toBe('clarification');
    expect(again.pending).toContain('הוסף ספק');
    expect(again.pending).not.toContain('הוסף לקוח');
    expect((await g('מחק לי')).actions).toBeUndefined();
  });
  it('archive requests that contain חדש or a create word are still refused, but a name after בשם may contain an archive word', async () => {
    const d = ds({ ProductEntity: [{ id: 14, userId: 1, categoryId: 9, supplierId: 10, name: 'UIQA Kiwi' }], CustomerEntity: [{ id: 3, userId: 1, name: 'דנה' }] });
    const g = async (t: string) => (await new AssistantActionParser(d).interpret(t, 5, 1, 1)) as any;
    for (const t of ['ארכב את המוצר החדש UIQA Kiwi', 'העבר את הלקוח החדש דנה לארכיון', 'העבר את הלקוח החדש לארכיון', 'הוסף ותארכב את המוצר UIQA Kiwi']) {
      const r = await g(t);
      expect(r.actions).toBeUndefined();
      expect(r.pending).toBeUndefined();
    }
    expect((await g('הוסף לקוח בשם ארכיון')).actions.map((a: any) => [a.kind, a.input.name])).toEqual([['customer.create', 'ארכיון']]);
    expect((await g('צור לקוח חדש בשם ארכיון ישן טלפון 0501234567')).actions.map((a: any) => [a.kind, a.input.name])).toEqual([['customer.create', 'ארכיון ישן']]);
  });
  it('the בשם name span only hides an archive word for a create request', async () => {
    const d = ds({ CustomerEntity: [{ id: 3, userId: 1, name: 'דנה' }] });
    const g = async (t: string) => (await new AssistantActionParser(d).interpret(t, 5, 1, 1)) as any;
    for (const t of ['ארכב את הלקוח בשם דנה', 'העבר לארכיון את הלקוח בשם דנה', 'הסר את הלקוח בשם דנה לארכיון', 'ארכב את הלקוח בשם דנה והוסף לקוח בשם דני']) {
      const r = await g(t);
      expect(r.actions).toBeUndefined();
      expect(r.pending).toBeUndefined();
    }
    expect((await g('הוסף לקוח בשם ארכיון')).actions.map((a: any) => a.kind)).toEqual(['customer.create']);
  });
});
