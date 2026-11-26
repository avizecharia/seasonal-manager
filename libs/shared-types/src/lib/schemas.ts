import * as Joi from 'joi';
import { UpdateGoodsCostInput, UpdateExpenseInput, PurchaseStatus, CreatePurchaseInput, ApproveClosingInput, UpdateProductInput, ApproveCarryOverInput, CreateExpenseInput, CreateCustomerInput, UpdateCustomerInput, CustomerType, CreateSupplierInput, UpdateSupplierInput, CreateSupplierPaymentInput, CreatePaymentInput, ArriveLineInput, PurchaseLineInput, CreateProductInput, CreateSaleInput, Grade, GoodsType, Moisture, PaymentMethod, OrderStatus, SaleMode, Species, UpdateNotesInput, ValidationResult } from './domain';

export const MAX_LINES = 100;
export const MAX_BOXES_PER_LINE = 1000;
export const MAX_ITEMS_PER_BOX = 10000;
const MAX_ID = 1_000_000_000;

const id = () => Joi.number().integer().min(1).max(MAX_ID).required();


export const MAX_MONEY = 1_000_000;
export const MAX_BOX_PRICE = 10_000_000;
export const MAX_ALERT_THRESHOLD = 2_147_483_647;

export const purchaseLineSchema = Joi.object<PurchaseLineInput>({
  productId: id(),
  boxCount: Joi.number().integer().min(1).max(MAX_BOXES_PER_LINE).required(),
  itemsPerBox: Joi.number().integer().min(1).max(MAX_ITEMS_PER_BOX).required(),
  unitCost: Joi.number().min(0).max(MAX_MONEY),
  boxPrice: Joi.number().min(0).max(MAX_BOX_PRICE),
}).oxor('unitCost', 'boxPrice');

export const createPurchaseSchema = Joi.object<CreatePurchaseInput>({
  seasonId: id(),
  supplierId: id(),
  type: Joi.string().valid(GoodsType.Regular, GoodsType.Consignment).required(),
  consignmentPercent: Joi.when('type', {
    is: GoodsType.Consignment,
    then: Joi.number().greater(0).max(100).required(),
    otherwise: Joi.forbidden(),
  }),
  status: Joi.string().valid(PurchaseStatus.Draft, PurchaseStatus.Active),
  lines: Joi.array().items(purchaseLineSchema).min(1).max(MAX_LINES).unique('productId').required(),
}).custom((value, helpers) => {
  const regular = value.type === GoodsType.Regular;
  for (let i = 0; i < value.lines.length; i++) {
    const hasCost = value.lines[i].unitCost !== undefined || value.lines[i].boxPrice !== undefined;
    if (regular && !hasCost) return helpers.message({ custom: `שורה ${i + 1}: חובה להזין מחיר קנייה ליחידה או לארגז` });
    if (!regular && hasCost) return helpers.message({ custom: `שורה ${i + 1}: בקונסיגנציה אין מחיר קנייה` });
  }
  return value;
});

export const arriveLineSchema = Joi.object<ArriveLineInput>({
  expectedRevision: Joi.number().integer().min(0).required(),
  boxCount: Joi.number().integer().min(1).max(MAX_BOXES_PER_LINE).required(),
});

export const createCustomerSchema = Joi.object<CreateCustomerInput>({
  name: Joi.string().trim().min(2).max(100).required(),
  phone: Joi.string().trim().pattern(/^[0-9+\-\s]{7,20}$/),
  email: Joi.string().trim().email({ tlds: { allow: false } }).max(200),
  type: Joi.string().valid(...Object.values(CustomerType)),
});

export const updateCustomerSchema = Joi.object<UpdateCustomerInput>({
  name: Joi.string().trim().min(2).max(100),
  phone: Joi.string().trim().pattern(/^[0-9+\-\s]{7,20}$/).allow(null),
  email: Joi.string().trim().email({ tlds: { allow: false } }).max(200).allow(null),
  type: Joi.string().valid(...Object.values(CustomerType)).allow(null),
}).min(1);

export const updateSupplierSchema = Joi.object<UpdateSupplierInput>({
  name: Joi.string().trim().min(2).max(100),
  phone: Joi.string().trim().pattern(/^[0-9+\-\s]{7,20}$/).allow(null),
  email: Joi.string().trim().email({ tlds: { allow: false } }).max(200).allow(null),
}).min(1);

export const updateNotesSchema = Joi.object<UpdateNotesInput>({
  notes: Joi.string().trim().max(2000).allow(null, '').required(),
});

// Dates travel as epoch milliseconds (UTC-midnight anchors for calendar-picked days).
const MAX_EPOCH_MS = 4_102_444_800_000; // 2100-01-01T00:00:00Z
const epochMs = () => Joi.number().integer().min(0).max(MAX_EPOCH_MS);

const notBeforePaidAt = (value: number, helpers: Joi.CustomHelpers) =>
  value >= helpers.state.ancestors[0].paidAt ? value : helpers.error('any.invalid');

export const createPaymentSchema = Joi.object<CreatePaymentInput>({
  seasonId: id(),
  customerId: id(),
  method: Joi.string().valid(...Object.values(PaymentMethod)).required(),
  amount: Joi.number().greater(0).max(10_000_000).required(),
  paidAt: epochMs().required(),
  dueDate: Joi.when('method', { is: PaymentMethod.Check, then: epochMs().custom(notBeforePaidAt), otherwise: Joi.forbidden() }),
});

export const createExpenseSchema = Joi.object<CreateExpenseInput>({
  seasonId: id(),
  description: Joi.string().trim().min(2).max(200).required(),
  amount: Joi.number().greater(0).max(10_000_000).required(),
  spentAt: epochMs().required(),
});

export const updateExpenseSchema = Joi.object<UpdateExpenseInput>({
  description: Joi.string().trim().min(2).max(200),
  amount: Joi.number().greater(0).max(10_000_000),
  spentAt: epochMs(),
}).min(1);

export const updateGoodsCostSchema = Joi.object<UpdateGoodsCostInput>({
  unitCost: Joi.number().greater(0).max(MAX_MONEY),
  boxPrice: Joi.number().greater(0).max(MAX_BOX_PRICE),
}).xor('unitCost', 'boxPrice');

export const approveCarryOverSchema = Joi.object<ApproveCarryOverInput>({
  seasonId: id(),
  sourceIds: Joi.array().items(id()).min(1).max(200).unique().required(),
});

export const approveClosingSchema = Joi.object<ApproveClosingInput>({
  seasonId: id(),
  boxIds: Joi.array().items(id()).min(1).max(1000).unique().required(),
});

export const updateProductSchema = Joi.object<UpdateProductInput>({
  name: Joi.string().trim().min(2).max(100),
  species: Joi.string().trim().max(100).allow(null),
  grade: Joi.string().trim().max(100).allow(null),
  carryOver: Joi.boolean(),
  basePrice: Joi.number().min(0).max(MAX_MONEY),
  purchaseCost: Joi.number().min(0).max(MAX_MONEY).allow(null),
  alertThreshold: Joi.number().integer().min(0).max(MAX_ALERT_THRESHOLD),
}).min(1);

export const createSupplierSchema = Joi.object<CreateSupplierInput>({
  name: Joi.string().trim().min(2).max(100).required(),
  phone: Joi.string().trim().pattern(/^[0-9+\-\s]{7,20}$/),
  email: Joi.string().trim().email({ tlds: { allow: false } }).max(200),
});

export const createSupplierPaymentSchema = Joi.object<CreateSupplierPaymentInput>({
  dueDate: Joi.when('method', { is: PaymentMethod.Check, then: epochMs().custom(notBeforePaidAt), otherwise: Joi.forbidden() }),
  seasonId: id(),
  supplierId: id(),
  method: Joi.string().valid(...Object.values(PaymentMethod)).default(PaymentMethod.Cash),
  amount: Joi.number().greater(0).max(10_000_000).required(),
  paidAt: epochMs().required(),
});

export const createSaleSchema = Joi.object<CreateSaleInput>({
  seasonId: id(),
  customerId: id(),
  mode: Joi.string().valid(SaleMode.OnSpot, SaleMode.PreOrder, SaleMode.OnCredit).required(),
  status: Joi.when('mode', {
    is: SaleMode.PreOrder,
    then: Joi.string().valid(OrderStatus.Draft, OrderStatus.Active).default(OrderStatus.Active),
    otherwise: Joi.forbidden(),
  }),
  lines: Joi.array()
    .items(
      Joi.object({
        boxId: id(),
        overridePrice: Joi.number().min(-MAX_MONEY).max(MAX_MONEY),
        overrideBoxPrice: Joi.number().min(-MAX_MONEY).max(MAX_BOX_PRICE),
      }).oxor('overridePrice', 'overrideBoxPrice')
    )
    .min(1)
    .max(MAX_LINES)
    .required(),
});

export const idParamSchema = Joi.object<{ id: number }>({
  id: Joi.string().pattern(/^[1-9][0-9]{0,8}$/).custom((v: string) => Number(v)).required(),
});

export const lineIdParamSchema = Joi.object<{ lineId: number }>({
  lineId: Joi.string().pattern(/^[1-9][0-9]{0,8}$/).custom((v: string) => Number(v)).required(),
});

const queryId = () => Joi.string().pattern(/^[1-9][0-9]{0,8}$/).custom((v: string) => Number(v));

export const seasonIdQuerySchema = Joi.object<{ seasonId: number }>({
  seasonId: queryId().default(1),
});

export const customerIdQuerySchema = Joi.object<{ customerId?: number }>({
  customerId: queryId(),
});

export const productQuerySchema = Joi.object<{ seasonId: number; supplierId?: number }>({
  seasonId: queryId().default(1),
  supplierId: queryId(),
});

export const createProductSchema = Joi.object<CreateProductInput>({
  seasonId: id(),
  supplierId: id(),
  name: Joi.string().trim().min(2).max(100).required(),
  species: Joi.string().trim().max(100),
  grade: Joi.string().trim().max(100),
  carryOver: Joi.boolean().default(true),
  basePrice: Joi.number().min(0).max(MAX_MONEY).required(),
  purchaseCost: Joi.number().min(0).max(MAX_MONEY),
  alertThreshold: Joi.number().integer().min(0).max(MAX_ALERT_THRESHOLD).default(0),
});

export const JOI_OPTIONS: Joi.ValidationOptions = { abortEarly: false, convert: false, stripUnknown: true };

const FIELD_MESSAGES: Record<string, string> = {
  seasonId: 'חובה לבחור עונה',
  name: 'שם חייב להיות 2-100 תווים',
  species: 'קטגוריה חייבת להיות עד 100 תווים',
  grade: 'דרגה חייבת להיות עד 100 תווים',
  carryOver: 'חובה לסמן אם המוצר עובר לעונה הבא',
  basePrice: 'מחיר מכירה חייב להיות מספר חיובי',
  purchaseCost: 'עלות קנייה חייבת להיות מספר חיובי',
  phone: 'מספר טלפון לא תקין',
  email: 'אימייל לא תקין',
  supplierId: 'חובה לבחור ספק',
  type: 'סוג סחורה חייב להיות רגיל או קונסיגנציה',
  amount: 'סכום חייב להיות מספר חיובי',
  paidAt: 'תאריך תשלום לא תקין',
  dueDate: 'תאריך פירעון חייב להיות תאריך תקין, לא לפני תאריך התשלום',
  description: 'תיאור ההוצאה חייב להיות 2-200 תווים',
  spentAt: 'תאריך הוצאה לא תקין',
  sourceIds: 'חובה לבחור לפחות הוצאה אחת מהרשימה',
  receivedAt: 'תאריך קבלה לא תקין',
  productId: 'חובה לבחור מוצר',
  purchaseId: 'חובה לבחור רכישה',
  customerId: 'חובה לבחור לקוח',
  mode: 'סוג המכירה לא נתמך',
  boxId: 'חובה לבחור פריט מהמלאי',
  overridePrice: 'מחיר לא תקין',
  boxCount: `מספר קרטונים חייב להיות 1-${MAX_BOXES_PER_LINE}`,
  itemsPerBox: `כמות בקרטון חייבת להיות 1-${MAX_ITEMS_PER_BOX}`,
  unitCost: 'מחיר קנייה לא תקין (0-1,000,000)',
  boxPrice: 'מחיר לארגז לא תקין (0-10,000,000)',
  overrideBoxPrice: 'מחיר לא תקין',
  alertThreshold: 'סף התראת מלאי לא תקין (מספר שלם 0 ומעלה)',
  notes: 'הערה חייבת להיות עד 2000 תווים',
};

function hebrewMessage(d: Joi.ValidationErrorItem): string {
  const [first, second] = d.path;
  const forbidden = d.type === 'any.unknown';
  if (d.type === 'custom') return d.message;
  if (d.path.length === 0) return 'גוף הבקשה חייב להיות אובייקט';
  if (first === 'consignmentPercent') return forbidden ? 'בקנייה רגילה אין אחוז קונסיגנציה' : 'בקונסיגנציה חובה אחוז בין 0 ל-100';
  if (d.type === 'object.xor' || d.type === 'object.oxor') return 'אי אפשר להזין גם מחיר ליחידה וגם מחיר לארגז';
  if (first === 'lines') {
    if (d.type === 'array.unique') return 'אותו מוצר לא יכול להופיע בשתי שורות באותה רכישה';
    if (typeof second === 'number') return `שורה ${second + 1}: ${FIELD_MESSAGES[String(d.path[2])] ?? 'שורה לא תקינה'}`;
    if (d.type === 'array.max') return `מקסימום ${MAX_LINES} שורות`;
    return 'חובה לפחות שורה אחת';
  }
  if (first === 'password' || first === 'newPassword') {
    if (d.type === 'any.required' || d.type === 'string.empty') return first === 'password' ? 'חובה להזין סיסמה' : 'חובה להזין סיסמה חדשה';
    return 'הסיסמה חייבת להיות באורך 8 תווים לפחות';
  }
  if (first === 'currentPassword') return 'חובה להזין את הסיסמה הנוכחית';
  return FIELD_MESSAGES[String(first)] ?? 'קלט לא תקין';
}

export function toHebrewErrors(error: Joi.ValidationError): string[] {
  return [...new Set(error.details.map(hebrewMessage))];
}

export function validateWithSchema<T>(schema: Joi.Schema<T>, raw: unknown): ValidationResult<T> {
  const { error, value } = schema.validate(raw, JOI_OPTIONS);
  return error ? { ok: false, errors: toHebrewErrors(error) } : { ok: true, value: value as T };
}

export const validatePurchaseLineInput = (raw: unknown): ValidationResult<PurchaseLineInput> =>
  validateWithSchema(purchaseLineSchema, raw);

export const validateArriveLineInput = (raw: unknown): ValidationResult<ArriveLineInput> =>
  validateWithSchema(arriveLineSchema, raw);

export const validatePurchaseInput = (raw: unknown): ValidationResult<CreatePurchaseInput> =>
  validateWithSchema(createPurchaseSchema, raw);

export const validateCustomerInput = (raw: unknown): ValidationResult<CreateCustomerInput> =>
  validateWithSchema(createCustomerSchema, raw);

export const validateSupplierInput = (raw: unknown): ValidationResult<CreateSupplierInput> =>
  validateWithSchema(createSupplierSchema, raw);

export const validatePaymentInput = (raw: unknown): ValidationResult<CreatePaymentInput> =>
  validateWithSchema(createPaymentSchema, raw);

export const validateExpenseInput = (raw: unknown): ValidationResult<CreateExpenseInput> =>
  validateWithSchema(createExpenseSchema, raw);

export const validateSupplierPaymentInput = (raw: unknown): ValidationResult<CreateSupplierPaymentInput> =>
  validateWithSchema(createSupplierPaymentSchema, raw);

export const validateSaleInput = (raw: unknown): ValidationResult<CreateSaleInput> =>
  validateWithSchema(createSaleSchema, raw);

export const validateProductInput = (raw: unknown): ValidationResult<CreateProductInput> =>
  validateWithSchema(createProductSchema, raw);

export const validateExpenseUpdate = (raw: unknown): ValidationResult<UpdateExpenseInput> =>
  validateWithSchema(updateExpenseSchema, raw);

export const validateGoodsCostUpdate = (raw: unknown): ValidationResult<UpdateGoodsCostInput> =>
  validateWithSchema(updateGoodsCostSchema, raw);

export const validateProductUpdate = (raw: unknown): ValidationResult<UpdateProductInput> =>
  validateWithSchema(updateProductSchema, raw);

export const validateCustomerUpdate = (raw: unknown): ValidationResult<UpdateCustomerInput> =>
  validateWithSchema(updateCustomerSchema, raw);

export const validateSupplierUpdate = (raw: unknown): ValidationResult<UpdateSupplierInput> =>
  validateWithSchema(updateSupplierSchema, raw);

export const validateNotesUpdate = (raw: unknown): ValidationResult<UpdateNotesInput> =>
  validateWithSchema(updateNotesSchema, raw);

export const credentialsSchema = Joi.object({
  email: Joi.string().email({ tlds: { allow: false } }).max(200).required().messages({ '*': 'אימייל לא תקין' }),
  password: Joi.string().min(8).max(200).required().messages({ '*': 'סיסמה חייבת להיות באורך 8 תווים לפחות' }),
});

export const changePasswordSchema = Joi.object({
  currentPassword: Joi.string().min(1).max(200).required().messages({ '*': 'חובה להזין את הסיסמה הנוכחית' }),
  newPassword: Joi.string().min(8).max(200).required().messages({ '*': 'סיסמה חייבת להיות באורך 8 תווים לפחות' }),
});

export const forgotPasswordSchema = Joi.object({
  email: Joi.string().email({ tlds: { allow: false } }).max(200).required().messages({ '*': 'אימייל לא תקין' }),
});

export const resetPasswordSchema = Joi.object({
  token: Joi.string().min(20).max(512).required().messages({ '*': 'קישור שחזור לא תקין' }),
  newPassword: Joi.string().min(8).max(200).required().messages({ '*': 'סיסמה חייבת להיות באורך 8 תווים לפחות' }),
});

export const createCategorySchema = Joi.object({
  name: Joi.string().trim().min(2).max(60).required(),
});

export const createSeasonSchema = Joi.object({
  categoryId: id(),
  year: Joi.number().integer().min(2000).max(2100).required(),
  startDate: epochMs().required(),
  endDate: epochMs().required(),
}).custom((v, helpers) => (v.endDate < v.startDate ? helpers.error('any.invalid') : v)).messages({ 'any.invalid': 'תאריך ההתחלה לא יכול להיות מאוחר מתאריך הסיום' });



export const updatePurchaseSchema = (createPurchaseSchema as Joi.ObjectSchema).keys({ expectedRevision: Joi.number().integer().min(0).required() });
export const updateOrderSchema = (createSaleSchema as Joi.ObjectSchema).keys({ expectedRevision: Joi.number().integer().min(0).required() });
