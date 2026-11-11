import { CreateGoodsReceiptInput, PurchaseRow } from '@seasonal-manager/shared-types';
import { getJson, postJson } from '../../Shared/Dal/Http';

export const postGoodsReceipt = (input: CreateGoodsReceiptInput) =>
  postJson<{ goodsReceiptId: number; boxesCreated: number }>('/api/goods-receipts', input);

export const getPurchases = (seasonId: number) => getJson<PurchaseRow[]>(`/api/goods-receipts?seasonId=${seasonId}`);
