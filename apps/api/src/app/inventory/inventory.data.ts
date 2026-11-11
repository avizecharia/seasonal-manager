import { Box, GoodsReceipt, GoodsType, Grade, Product, ProductCategory, Season, Species, Supplier } from '@seasonal-manager/shared-types';

/** נתוני דמה. בשלב הבא יוחלפו ב-PostgreSQL. */
export const CATEGORIES: ProductCategory[] = [
  { id: 1, name: 'ארבעת המינים' },
  { id: 2, name: 'מצות' },
];

export const SEASONS: Season[] = [
  { id: 1, categoryId: 1, year: 2026, name: 'ארבעת המינים 2026', startDate: '2026-09-01', endDate: '2026-10-10', active: true },
  { id: 2, categoryId: 2, year: 2026, name: 'מצות 2026', startDate: '2026-02-15', endDate: '2026-04-05', active: true },
];

/** ספקים ולקוחות חוצים עונות וקטגוריות. */
export const SUPPLIERS: Supplier[] = [
  { id: 1, name: 'משה כהן - מושב' },
  { id: 2, name: 'מטעי הגליל' },
  { id: 3, name: 'יבוא מקורפו' },
  { id: 4, name: 'מאפיית המצות' },
];

export const PRODUCTS: Product[] = [
  { id: 1, categoryId: 1, name: 'אתרוג', species: Species.Etrog, grade: Grade.Mehudar, basePrice: 120 },
  { id: 2, categoryId: 1, name: 'אתרוג', species: Species.Etrog, grade: Grade.A, basePrice: 70 },
  { id: 3, categoryId: 1, name: 'לולב', species: Species.Lulav, grade: Grade.Mehudar, basePrice: 45 },
  { id: 4, categoryId: 1, name: 'הדס', species: Species.Hadas, grade: Grade.A, basePrice: 15 },
  { id: 5, categoryId: 1, name: 'ערבה', species: Species.Aravah, grade: Grade.Regular, basePrice: 8 },
  { id: 6, categoryId: 2, name: 'מצה שמורה', basePrice: 90 },
  { id: 7, categoryId: 2, name: 'מצה מכונה', basePrice: 18 },
];

export const RECEIPTS: GoodsReceipt[] = [
  { id: 1, seasonId: 1, supplierId: 1, type: GoodsType.Regular, unitCost: 80, receivedAt: '2026-09-10' },
  { id: 2, seasonId: 1, supplierId: 2, type: GoodsType.Consignment, consignmentPercent: 25, receivedAt: '2026-09-12' },
  { id: 3, seasonId: 1, supplierId: 3, type: GoodsType.Consignment, consignmentPercent: 30, receivedAt: '2026-09-14' },
  { id: 4, seasonId: 2, supplierId: 4, type: GoodsType.Regular, unitCost: 12, receivedAt: '2026-02-20' },
];

export const BOXES: Box[] = [
  { id: 1, seasonId: 1, productId: 1, goodsReceiptId: 1, itemCount: 12 },
  { id: 2, seasonId: 1, productId: 2, goodsReceiptId: 1, itemCount: 20 },
  { id: 3, seasonId: 1, productId: 3, goodsReceiptId: 2, itemCount: 50 },
  { id: 4, seasonId: 1, productId: 4, goodsReceiptId: 2, itemCount: 100 },
  { id: 5, seasonId: 1, productId: 5, goodsReceiptId: 3, itemCount: 200 },
  { id: 6, seasonId: 1, productId: 1, goodsReceiptId: 3, itemCount: 10 },
  { id: 7, seasonId: 2, productId: 6, goodsReceiptId: 4, itemCount: 10 },
  { id: 8, seasonId: 2, productId: 7, goodsReceiptId: 4, itemCount: 40 },
];
