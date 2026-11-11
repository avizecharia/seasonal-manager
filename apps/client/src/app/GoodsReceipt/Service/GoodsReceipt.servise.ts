import { CreateGoodsReceiptInput } from '@seasonal-manager/shared-types';
import { getPurchases, postGoodsReceipt } from '../Dal/GoodsReceipt.dal';

export const createGoodsReceipt = (input: CreateGoodsReceiptInput) => postGoodsReceipt(input);

export const fetchPurchases = (seasonId: number) => getPurchases(seasonId);
