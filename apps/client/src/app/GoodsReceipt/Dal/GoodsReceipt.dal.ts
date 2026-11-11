import { CreateGoodsReceiptInput } from '@seasonal-manager/shared-types';
import { postJson } from '../../Shared/Dal/Http';

export const postGoodsReceipt = (input: CreateGoodsReceiptInput) =>
  postJson<{ goodsReceiptId: number; boxesCreated: number }>('/api/goods-receipts', input);
