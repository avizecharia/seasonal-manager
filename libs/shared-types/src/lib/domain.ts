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
