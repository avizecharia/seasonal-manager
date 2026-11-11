import { CreateGoodsReceiptInput, Product, Season, Supplier } from '@seasonal-manager/shared-types';

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

export const fetchSeasons = () => getJson<Season[]>('/api/seasons');
export const fetchSuppliers = () => getJson<Supplier[]>('/api/suppliers');
export const fetchProducts = (seasonId: number) => getJson<Product[]>(`/api/products?seasonId=${seasonId}`);

export class ApiError extends Error {
  constructor(message: string, readonly errors: string[] = []) {
    super(message);
  }
}

export async function createGoodsReceipt(input: CreateGoodsReceiptInput): Promise<{ goodsReceiptId: number; boxesCreated: number }> {
  const res = await fetch('/api/goods-receipts', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(body.message ?? 'שגיאה בשמירה', Array.isArray(body.errors) ? body.errors : []);
  }
  return res.json();
}
