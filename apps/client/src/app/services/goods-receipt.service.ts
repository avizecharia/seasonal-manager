import { CreateGoodsReceiptInput } from '@seasonal-manager/shared-types';
import { postJson } from '../dal/http';

export const createGoodsReceipt = (input: CreateGoodsReceiptInput) =>
  postJson<{ goodsReceiptId: number; boxesCreated: number }>('/api/goods-receipts', input);
