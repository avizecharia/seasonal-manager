/**
 * שכבת Route: טבלת הנתיבים של ה-API במקום אחד (הקידומת /api מוגדרת ב-main.ts).
 * Route -> Controller -> Service -> DAL -> Helpers.
 */
export const ROUTES = {
  seasons: 'seasons',
  suppliers: 'suppliers',
  products: 'products',
  inventory: 'inventory',
  goodsReceipts: 'goods-receipts',
} as const;
