import { CreateGoodsReceiptInput } from '@seasonal-manager/shared-types';
import { postGoodsReceipt } from '../Dal/GoodsReceipt.dal';

export const createGoodsReceipt = (input: CreateGoodsReceiptInput) => postGoodsReceipt(input);
