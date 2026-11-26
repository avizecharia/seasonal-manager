/**
 * Catalog action candidate resolver - pure tests with a fake read port. The
 * resolver owns no DB handle (the port is injected), so binding, enum,
 * boolean-evidence and schema behavior are all provable without a database.
 * The TypeORM read port itself is covered by tests/action-resolver.int.spec.ts.
 */
import { CustomerType } from '@seasonal-manager/shared-types';
import type { ActionCandidate } from './AssistantAction.candidate';
import type { ActionChatContext } from './AssistantAction.interpreter';
import {
  ActionResolverReads,
  AssistantActionResolver,
  OwnedNameRow,
  OwnedProductRow,
  OwnedSeasonRow,
} from './AssistantAction.resolver';

const customers: OwnedNameRow[] = [
  { id: 11, name: 'ישיבת בני עקיבא', archivedAt: null },
  { id: 12, name: 'דוד כהן', archivedAt: null },
  { id: 13, name: 'משה לוי', archivedAt: 1_700_000_000_000 },
  { id: 14, name: 'כפול', archivedAt: null },
  { id: 15, name: 'כפול', archivedAt: null },
];
const suppliers: OwnedNameRow[] = [
  { id: 21, name: 'משה כהן - מושב', archivedAt: null },
  { id: 22, name: 'מטעי הגליל', archivedAt: null },
  { id: 23, name: 'ספק ישן', archivedAt: 1_700_000_000_000 },
];
const products: OwnedProductRow[] = [
  { id: 31, name: 'אתרוג', categoryId: 1, supplierId: 21, archivedAt: null },
  { id: 32, name: 'אתרוג', categoryId: 1, supplierId: 22, archivedAt: null },
  { id: 33, name: 'לולב', categoryId: 1, supplierId: 22, archivedAt: null },
  { id: 34, name: 'הדס ישן', categoryId: 1, supplierId: 22, archivedAt: 1_700_000_000_000 },
];
const seasons: OwnedSeasonRow[] = [
  { id: 41, name: 'ארבעת המינים 2026', categoryId: 1 },
  { id: 42, name: 'מצות 2026', categoryId: 2 },
];

const reads: ActionResolverReads = {
  listCustomers: async () => customers,
  listSuppliers: async () => suppliers,
  listProducts: async () => products,
  listSeasons: async () => seasons,
};
const resolver = new AssistantActionResolver(reads);
const ctx: ActionChatContext = {
  currentSeasonId: 41,
  ownerId: 1,
  conversationId: 7,
  previousActions: [],
};

const f = (path: string, value: string | number | boolean | null, evidence?: string) => ({
  path,
  value,
  evidence: evidence ?? String(value),
});
const candidate = (over: Partial<ActionCandidate>): ActionCandidate => ({
  kind: 'customer.create',
  fields: [],
  ...over,
});
const TEXT = 'צור לקוח חדש בשם ישראל ישראלי, הטלפון שלו 050-1234567, הוא בית כנסת';

describe('AssistantActionResolver - customer', () => {
  it('creates a customer with type mapped from the canonical Hebrew label', async () => {
    const out = await resolver.resolve(
      candidate({
        kind: 'customer.create',
        fields: [
          f('name', 'ישראל ישראלי'),
          f('phone', '050-1234567'),
          f('type', 'בית כנסת'),
        ],
      }),
      TEXT,
      ctx,
    );
    expect(out).toEqual([
      {
        kind: 'customer.create',
        input: { name: 'ישראל ישראלי', phone: '050-1234567', type: CustomerType.Synagogue },
      },
    ]);
  });

  it('returns null for an unmappable customer type wording', async () => {
    const out = await resolver.resolve(
      candidate({ kind: 'customer.create', fields: [f('name', 'ישראל ישראלי'), f('type', 'שותף עסקי')] }),
      TEXT,
      ctx,
    );
    expect(out).toBeNull();
  });

  it('returns null when the create name is missing', async () => {
    expect(
      await resolver.resolve(candidate({ kind: 'customer.create', fields: [f('phone', '050-1234567')] }), TEXT, ctx),
    ).toBeNull();
  });

  it('returns null when the name fails the canonical schema (too short)', async () => {
    expect(
      await resolver.resolve(candidate({ kind: 'customer.create', fields: [f('name', 'א')] }), 'צור לקוח א', ctx),
    ).toBeNull();
  });

  it('updates a uniquely named customer; explicit null clears a field', async () => {
    const text = 'תעדכן את דוד כהן, תמחק את הטלפון';
    const out = await resolver.resolve(
      candidate({
        kind: 'customer.update',
        target: { label: 'דוד כהן', evidence: 'דוד כהן' },
        fields: [f('phone', null, 'תמחק את הטלפון')],
      }),
      text,
      ctx,
    );
    expect(out).toEqual([{ kind: 'customer.update', targetId: 12, input: { phone: null } }]);
  });

  it('update with an empty patch returns null (canonical min-one-field rule)', async () => {
    const text = 'תעדכן את דוד כהן';
    expect(
      await resolver.resolve(
        candidate({ kind: 'customer.update', target: { label: 'דוד כהן', evidence: 'דוד כהן' }, fields: [] }),
        text,
        ctx,
      ),
    ).toBeNull();
  });

  it('an ambiguous customer name returns null, never a guess', async () => {
    const text = 'תמחק את כפול';
    expect(
      await resolver.resolve(
        candidate({ kind: 'customer.remove', target: { label: 'כפול', evidence: 'כפול' } }),
        text,
        ctx,
      ),
    ).toBeNull();
  });

  it('remove binds only an active record; an archived name is not removable', async () => {
    const text = 'תמחק את משה לוי';
    expect(
      await resolver.resolve(
        candidate({ kind: 'customer.remove', target: { label: 'משה לוי', evidence: 'משה לוי' } }),
        text,
        ctx,
      ),
    ).toBeNull();
  });

  it('restore binds only an archived record, matching case-insensitively', async () => {
    const text = 'שחזר את משה לוי מהארכיון';
    const out = await resolver.resolve(
      candidate({ kind: 'customer.restore', target: { label: 'משה לוי', evidence: 'משה לוי' } }),
      text,
      ctx,
    );
    expect(out).toEqual([{ kind: 'customer.restore', targetId: 13 }]);
  });
});

describe('AssistantActionResolver - supplier', () => {
  it('creates and updates a supplier', async () => {
    const text = 'צור ספק חדש יבוא הדרום עם מייל south@example.com';
    const out = await resolver.resolve(
      candidate({
        kind: 'supplier.create',
        fields: [f('name', 'יבוא הדרום'), f('email', 'south@example.com')],
      }),
      text,
      ctx,
    );
    expect(out).toEqual([
      { kind: 'supplier.create', input: { name: 'יבוא הדרום', email: 'south@example.com' } },
    ]);
  });

  it('update binds the unique supplier and validates the patch', async () => {
    const text = 'תעדכן את מטעי הגליל, הטלפון 04-7654321';
    const out = await resolver.resolve(
      candidate({
        kind: 'supplier.update',
        target: { label: 'מטעי הגליל', evidence: 'מטעי הגליל' },
        fields: [f('phone', '04-7654321')],
      }),
      text,
      ctx,
    );
    expect(out).toEqual([{ kind: 'supplier.update', targetId: 22, input: { phone: '04-7654321' } }]);
  });

  it('an invalid phone in the patch returns null', async () => {
    const text = 'תעדכן את מטעי הגליל, הטלפון שלום';
    expect(
      await resolver.resolve(
        candidate({
          kind: 'supplier.update',
          target: { label: 'מטעי הגליל', evidence: 'מטעי הגליל' },
          fields: [f('phone', 'שלום')],
        }),
        text,
        ctx,
      ),
    ).toBeNull();
  });
});

describe('AssistantActionResolver - product', () => {
  const createText =
    'צור מוצר חדש אתרוג יוון מספק משה כהן - מושב בעונה ארבעת המינים 2026, מחיר מכירה 95, עלות קנייה 60, לא עובר לעונה הבאה';

  it('creates a product binding season and supplier labels, carryOver false from negated evidence', async () => {
    const out = await resolver.resolve(
      candidate({
        kind: 'product.create',
        fields: [
          f('season', 'ארבעת המינים 2026'),
          f('supplier', 'משה כהן - מושב'),
          f('name', 'אתרוג יוון'),
          f('basePrice', 95, '95'),
          f('purchaseCost', 60, '60'),
          f('carryOver', false, 'לא עובר לעונה הבאה'),
        ],
      }),
      createText,
      ctx,
    );
    expect(out).toEqual([
      {
        kind: 'product.create',
        input: {
          seasonId: 41,
          supplierId: 21,
          name: 'אתרוג יוון',
          basePrice: 95,
          purchaseCost: 60,
          carryOver: false,
          alertThreshold: 0,
        },
      },
    ]);
  });

  it('carryOver true against negated evidence returns null (meaning mismatch)', async () => {
    expect(
      await resolver.resolve(
        candidate({
          kind: 'product.create',
          fields: [
            f('supplier', 'משה כהן - מושב'),
            f('name', 'אתרוג יוון'),
            f('basePrice', 95, '95'),
            f('carryOver', true, 'לא עובר לעונה הבאה'),
          ],
        }),
        createText,
        ctx,
      ),
    ).toBeNull();
  });

  it('missing season field falls back to the owned current season', async () => {
    const out = await resolver.resolve(
      candidate({
        kind: 'product.create',
        fields: [f('supplier', 'משה כהן - מושב'), f('name', 'אתרוג יוון'), f('basePrice', 95, '95'),f('purchaseCost',60,'60'),f('carryOver',false,'לא עובר לעונה הבאה')],
      }),
      createText.replace(' בעונה ארבעת המינים 2026',''),
      ctx,
    );
    expect(out?.[0]?.input).toMatchObject({ seasonId: 41 });
  });

  it('an unowned current season id returns null', async () => {
    const out = await resolver.resolve(
      candidate({
        kind: 'product.create',
        fields: [f('supplier', 'משה כהן - מושב'), f('name', 'אתרוג יוון'), f('basePrice', 95, '95')],
      }),
      createText,
      { ...ctx, currentSeasonId: 999 },
    );
    expect(out).toBeNull();
  });

  it('a negative price fails the canonical schema', async () => {
    expect(
      await resolver.resolve(
        candidate({
          kind: 'product.create',
          fields: [f('supplier', 'משה כהן - מושב'), f('name', 'אתרוג יוון'), f('basePrice', -5, '-5')],
        }),
        'צור מוצר אתרוג יוון מספק משה כהן - מושב במחיר -5',
        ctx,
      ),
    ).toBeNull();
  });

  it('an archived supplier cannot take a new product', async () => {
    expect(
      await resolver.resolve(
        candidate({
          kind: 'product.create',
          fields: [f('supplier', 'ספק ישן'), f('name', 'אתרוג יוון'), f('basePrice', 95, '95')],
        }),
        'צור מוצר אתרוג יוון מספק ספק ישן במחיר 95',
        ctx,
      ),
    ).toBeNull();
  });

  it('group linking: a supplier created earlier in the envelope binds via its server ref', async () => {
    const text = 'צור ספק חדש יבוא הדרום וצור מוצר אתרוג יוון מספק יבוא הדרום במחיר 95';
    const withGroup: ActionChatContext = {
      ...ctx,
      resolvedActions: [
        { kind: 'supplier.create', ref: 'candidate_0', input: { name: 'יבוא הדרום' } },
      ],
    };
    const out = await resolver.resolve(
      candidate({
        kind: 'product.create',
        fields: [f('supplier', 'יבוא הדרום'), f('name', 'אתרוג יוון'), f('basePrice', 95, '95')],
      }),
      text,
      withGroup,
    );
    expect(out).toEqual([
      {
        kind: 'product.create',
        input: {
          seasonId: 41,
          supplierId: { $ref: 'candidate_0' },
          name: 'אתרוג יוון',
          basePrice: 95,
          carryOver: true,
          alertThreshold: 0,
        },
      },
    ]);
  });

  it('group linking: an existing active same-name supplier wins over an earlier create', async () => {
    const text = 'צור מוצר אתרוג יוון מספק מטעי הגליל במחיר 95';
    const withGroup: ActionChatContext = {
      ...ctx,
      resolvedActions: [
        { kind: 'supplier.create', ref: 'candidate_0', input: { name: 'מטעי הגליל' } },
      ],
    };
    const out = await resolver.resolve(
      candidate({
        kind: 'product.create',
        fields: [f('supplier', 'מטעי הגליל'), f('name', 'אתרוג יוון'), f('basePrice', 95, '95')],
      }),
      text,
      withGroup,
    );
    expect(out?.[0]?.input).toMatchObject({ supplierId: 22 });
  });

  it('group linking: two earlier creates with the same name are an ambiguous duplicate group', async () => {
    const text = 'צור מוצר אתרוג יוון מספק יבוא הדרום במחיר 95';
    const withGroup: ActionChatContext = {
      ...ctx,
      resolvedActions: [
        { kind: 'supplier.create', ref: 'candidate_0', input: { name: 'יבוא הדרום' } },
        { kind: 'supplier.create', ref: 'candidate_1', input: { name: 'יבוא הדרום' } },
      ],
    };
    expect(
      await resolver.resolve(
        candidate({
          kind: 'product.create',
          fields: [f('supplier', 'יבוא הדרום'), f('name', 'אתרוג יוון'), f('basePrice', 95, '95')],
        }),
        text,
        withGroup,
      ),
    ).toBeNull();
  });

  it('group linking: an earlier create without a server ref cannot be referenced', async () => {
    const text = 'צור מוצר אתרוג יוון מספק יבוא הדרום במחיר 95';
    const withGroup: ActionChatContext = {
      ...ctx,
      resolvedActions: [{ kind: 'supplier.create', input: { name: 'יבוא הדרום' } }],
    };
    expect(
      await resolver.resolve(
        candidate({
          kind: 'product.create',
          fields: [f('supplier', 'יבוא הדרום'), f('name', 'אתרוג יוון'), f('basePrice', 95, '95')],
        }),
        text,
        withGroup,
      ),
    ).toBeNull();
  });

  it('group linking: a matching earlier create does not rescue other invalid fields', async () => {
    const text = 'צור מוצר אתרוג יוון מספק יבוא הדרום במחיר -5';
    const withGroup: ActionChatContext = {
      ...ctx,
      resolvedActions: [
        { kind: 'supplier.create', ref: 'candidate_0', input: { name: 'יבוא הדרום' } },
      ],
    };
    expect(
      await resolver.resolve(
        candidate({
          kind: 'product.create',
          fields: [f('supplier', 'יבוא הדרום'), f('name', 'אתרוג יוון'), f('basePrice', -5, '-5')],
        }),
        text,
        withGroup,
      ),
    ).toBeNull();
  });

  it('update: a product name shared by two suppliers is ambiguous', async () => {
    const text = 'תעדכן את האתרוג למחיר 130';
    expect(
      await resolver.resolve(
        candidate({
          kind: 'product.update',
          target: { label: 'אתרוג', evidence: 'האתרוג' },
          fields: [f('basePrice', 130, '130')],
        }),
        text,
        ctx,
      ),
    ).toBeNull();
  });

  it('update: a unique product binds and the patch validates', async () => {
    const text = 'תעדכן את הלולב למחיר 50';
    const out = await resolver.resolve(
      candidate({
        kind: 'product.update',
        target: { label: 'לולב', evidence: 'הלולב' },
        fields: [f('basePrice', 50, '50')],
      }),
      text,
      ctx,
    );
    expect(out).toEqual([{ kind: 'product.update', targetId: 33, input: { basePrice: 50 } }]);
  });

  it('remove binds an active product; restore binds the archived one', async () => {
    expect(
      await resolver.resolve(
        candidate({ kind: 'product.remove', target: { label: 'הדס ישן', evidence: 'הדס ישן' } }),
        'תמחק את הדס ישן',
        ctx,
      ),
    ).toBeNull();
    expect(
      await resolver.resolve(
        candidate({ kind: 'product.restore', target: { label: 'הדס ישן', evidence: 'הדס ישן' } }),
        'שחזר את הדס ישן',
        ctx,
      ),
    ).toEqual([{ kind: 'product.restore', targetId: 34 }]);
  });
});

describe('AssistantActionResolver - evidence and coverage', () => {
  it('rejects evidence that is not a literal span of the user message', async () => {
    const out = await resolver.resolve(
      candidate({ kind: 'customer.create', fields: [f('name', 'ישראל ישראלי', 'שם אחר לגמרי')] }),
      TEXT,
      ctx,
    );
    expect(out).toBeNull();
  });

  it('rejects a target label that is not inside its evidence', async () => {
    const out = await resolver.resolve(
      candidate({
        kind: 'customer.remove',
        target: { label: 'דוד כהן', evidence: 'דוד' },
      }),
      'תמחק את דוד',
      ctx,
    );
    expect(out).toBeNull();
  });

  it.each([
    'order.create',
    'order.cancel',
    'purchase.create',
    'purchase.activate',
    'payment.customer',
    'payment.supplier',
    'check.redeem',
    'season.close',
  ] as const)('%s returns null in the catalog resolver (transactions lanes own it)', async (kind) => {
    const out = await resolver.resolve(candidate({ kind, fields: [] }), 'טקסט', ctx);
    expect(out).toBeNull();
  });

  it('a lane-registered kind resolver wins and can answer for its kind', async () => {
    const withExtra = new AssistantActionResolver(reads, {
      'season.close': async () => ({ kind: 'season.close', input: { seasonId: 41 } }),
    });
    const out = await withExtra.resolve(candidate({ kind: 'season.close', fields: [] }), 'סגור עונה', ctx);
    expect(out).toEqual([{ kind: 'season.close', input: { seasonId: 41 } }]);
  });
});

it.each([['phone',501234567,'0501234567'],['email',true,'true'],['species',1,'1'],['grade',true,'true'],['basePrice','40','40'],['season',41,'41']])('does not drop a wrong-typed present catalog %s',async(path,value,evidence)=>{const product=['species','grade','basePrice','season'].includes(String(path));const fields=product?[f('name','מוצר חדש'),f('supplier','מטעי הגליל'),f('basePrice',40,'40')]:[f('name','לקוח חדש')];const c:ActionCandidate={kind:product?'product.create':'customer.create',fields:[...fields.filter(x=>x.path!==path),f(String(path),value as any,String(evidence))]};const text=product?'הוסף מוצר בשם "מוצר חדש" מספק "מטעי הגליל" במחיר בסיס 40 '+evidence:'הוסף לקוח בשם "לקוח חדש" טלפון '+evidence;expect(await resolver.resolve(c,text,ctx)).toBeNull();});
