/** טיפוסים משותפים ל-web ול-api. מקור האמת למודל הנתונים. */

export enum Species {
  Etrog = 'etrog', // אתרוג
  Lulav = 'lulav', // לולב
  Hadas = 'hadas', // הדס
  Aravah = 'aravah', // ערבה
}

export enum Grade {
  Mehudar = 'mehudar', // מהודר
  A = 'a',
  B = 'b',
  Regular = 'regular', // רגיל
}

export enum GoodsType {
  Regular = 'regular', // קנייה רגילה
  Consignment = 'consignment', // קונסיגנציה
}

export enum SaleMode {
  OnSpot = 'on_spot', // במקום
  PreOrder = 'pre_order', // הזמנה מראש + איסוף
  OnCredit = 'on_credit', // באשראי (חוב)
}

export enum PaymentDirection {
  FromCustomer = 'from_customer', // גביית חוב מלקוח
  ToSupplier = 'to_supplier', // תשלום לספק
}

/** קטגוריית מוצרים: ארבעת המינים, מצות, וכו'. */
export interface ProductCategory {
  id: number;
  name: string; // "ארבעת המינים", "מצות"
}

/**
 * עונה = קטגוריה + שנה. "ארבעת המינים 2026" ו"מצות 2026" הן עונות נפרדות
 * שיכולות לחפוף בזמן. מלאי ומכירות שייכים לעונה; לקוחות, ספקים ויתרות חוצים עונות.
 */
export interface Season {
  id: number;
  categoryId: number;
  year: number;
  name: string; // "ארבעת המינים 2026"
  startDate: string;
  endDate: string;
  active: boolean;
}

export interface Supplier {
  id: number;
  name: string;
  phone?: string;
}

export interface Product {
  id: number;
  categoryId: number;
  /** שם תצוגה, למשל "אתרוג" או "מצה שמורה" */
  name: string;
  /** רק לארבעת המינים */
  species?: Species;
  grade?: Grade;
  /** מחיר בסיס ליחידה בש"ח */
  basePrice: number;
}

export interface Box {
  id: number;
  seasonId: number;
  productId: number;
  goodsReceiptId: number;
  /** כמה יחידות בקרטון */
  itemCount: number;
}

export interface GoodsReceipt {
  id: number;
  seasonId: number;
  supplierId: number;
  type: GoodsType;
  /** אחוז לספק - רק בקונסיגנציה, ומשתנה בין קבלות */
  consignmentPercent?: number;
  receivedAt: string;
  /** מחיר קנייה ליחידה - רק בקנייה רגילה */
  unitCost?: number;
}

export interface Customer {
  id: number;
  name: string;
  phone?: string;
}

export interface Sale {
  id: number;
  seasonId: number;
  customerId: number;
  mode: SaleMode;
  boxId: number;
  quantity: number;
  /** מחיר בפועל ליחידה; ללא ערך = מחיר הבסיס של המוצר */
  overridePrice?: number;
  pickedUp?: boolean; // להזמנה מראש
  createdAt: string;
}

export interface Payment {
  id: number;
  direction: PaymentDirection;
  customerId?: number;
  supplierId?: number;
  amount: number;
  paidAt: string;
  /** תאריך פירעון לספק - עד 90 יום */
  dueDate?: string;
}

/** שורת מלאי למסך המלאי */
export interface InventoryRow {
  boxId: number;
  productName: string;
  gradeLabel?: string;
  itemCount: number;
  goodsType: GoodsType;
  supplierName: string;
}

export const SPECIES_LABELS: Record<Species, string> = {
  [Species.Etrog]: 'אתרוג',
  [Species.Lulav]: 'לולב',
  [Species.Hadas]: 'הדס',
  [Species.Aravah]: 'ערבה',
};

export const GRADE_LABELS: Record<Grade, string> = {
  [Grade.Mehudar]: 'מהודר',
  [Grade.A]: 'א',
  [Grade.B]: 'ב',
  [Grade.Regular]: 'רגיל',
};

export const GOODS_TYPE_LABELS: Record<GoodsType, string> = {
  [GoodsType.Regular]: 'רגיל',
  [GoodsType.Consignment]: 'קונסיגנציה',
};

/** מחיר בפועל של מכירה: דריסה אם קיימת, אחרת מחיר בסיס. */
export function effectivePrice(basePrice: number, overridePrice?: number): number {
  return overridePrice ?? basePrice;
}

/** גבול תשלום לספק בימים */
export const MAX_SUPPLIER_CREDIT_DAYS = 90;

/** שורה בקבלת סחורה: כמה קרטונים ממוצר מסוים, וכמה יחידות בכל קרטון. */
export interface GoodsReceiptLineInput {
  productId: number;
  boxCount: number;
  itemsPerBox: number;
}

export interface CreateGoodsReceiptInput {
  seasonId: number;
  supplierId: number;
  type: GoodsType;
  /** חובה (1-100) בקונסיגנציה, אסור בקנייה רגילה */
  consignmentPercent?: number;
  /** מחיר קנייה ליחידה, רק בקנייה רגילה */
  unitCost?: number;
  receivedAt: string; // YYYY-MM-DD
  lines: GoodsReceiptLineInput[];
}

export type ValidationResult<T> = { ok: true; value: T } | { ok: false; errors: string[] };

export const MAX_RECEIPT_LINES = 100;
export const MAX_BOXES_PER_LINE = 1000;
export const MAX_ITEMS_PER_BOX = 10000;

const isPosInt = (v: unknown, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= max;

function isRealDate(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/**
 * ולידציה אחת לשרת ולטופס. לא סומכים על הלקוח: השרת מריץ אותה שוב.
 * מחזיר רק שדות מוכרים (שדות עודפים נזרקים).
 */
export function validateGoodsReceiptInput(raw: unknown): ValidationResult<CreateGoodsReceiptInput> {
  const errors: string[] = [];
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, errors: ['גוף הבקשה חייב להיות אובייקט'] };
  }
  const r = raw as Record<string, unknown>;

  if (!isPosInt(r['seasonId'], 1_000_000_000)) errors.push('חובה לבחור עונה');
  if (!isPosInt(r['supplierId'], 1_000_000_000)) errors.push('חובה לבחור ספק');
  if (r['type'] !== GoodsType.Regular && r['type'] !== GoodsType.Consignment) {
    errors.push('סוג סחורה חייב להיות רגיל או קונסיגנציה');
  }
  if (!isRealDate(r['receivedAt'])) errors.push('תאריך קבלה לא תקין (YYYY-MM-DD)');

  const pct = r['consignmentPercent'];
  const cost = r['unitCost'];
  if (r['type'] === GoodsType.Consignment) {
    if (typeof pct !== 'number' || !Number.isFinite(pct) || pct <= 0 || pct > 100) {
      errors.push('בקונסיגנציה חובה אחוז בין 0 ל-100');
    }
    if (cost !== undefined && cost !== null) errors.push('בקונסיגנציה אין מחיר קנייה');
  } else if (r['type'] === GoodsType.Regular) {
    if (pct !== undefined && pct !== null) errors.push('בקנייה רגילה אין אחוז קונסיגנציה');
    if (cost !== undefined && cost !== null && (typeof cost !== 'number' || !Number.isFinite(cost) || cost < 0)) {
      errors.push('מחיר קנייה לא תקין');
    }
  }

  const lines = r['lines'];
  if (!Array.isArray(lines) || lines.length < 1) {
    errors.push('חובה לפחות שורה אחת');
  } else if (lines.length > MAX_RECEIPT_LINES) {
    errors.push(`מקסימום ${MAX_RECEIPT_LINES} שורות בקבלה`);
  } else {
    lines.forEach((l, i) => {
      const n = i + 1;
      const o = (typeof l === 'object' && l !== null ? l : {}) as Record<string, unknown>;
      if (!isPosInt(o['productId'], 1_000_000_000)) errors.push(`שורה ${n}: חובה לבחור מוצר`);
      if (!isPosInt(o['boxCount'], MAX_BOXES_PER_LINE)) errors.push(`שורה ${n}: מספר קרטונים חייב להיות 1-${MAX_BOXES_PER_LINE}`);
      if (!isPosInt(o['itemsPerBox'], MAX_ITEMS_PER_BOX)) errors.push(`שורה ${n}: כמות בקרטון חייבת להיות 1-${MAX_ITEMS_PER_BOX}`);
    });
  }

  if (errors.length > 0) return { ok: false, errors };
  const type = r['type'] as GoodsType;
  const value: CreateGoodsReceiptInput = {
    seasonId: r['seasonId'] as number,
    supplierId: r['supplierId'] as number,
    type,
    receivedAt: r['receivedAt'] as string,
    lines: (lines as Record<string, unknown>[]).map((l) => ({
      productId: l['productId'] as number,
      boxCount: l['boxCount'] as number,
      itemsPerBox: l['itemsPerBox'] as number,
    })),
  };
  if (type === GoodsType.Consignment) value.consignmentPercent = pct as number;
  else if (typeof cost === 'number') value.unitCost = cost;
  return { ok: true, value };
}
