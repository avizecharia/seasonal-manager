import { CreatePurchaseInput } from '@seasonal-manager/shared-types';
import { getPurchaseRecords, patchPurchase, postPurchase } from '../Dal/Purchase.dal';

export const fetchPurchaseRecords = (seasonId: number) => getPurchaseRecords(seasonId);

export const createPurchase = (input: CreatePurchaseInput) => postPurchase(input);

export const activatePurchase = (id: number) => patchPurchase(id, 'activate');

export const fulfillPurchase = (id: number) => patchPurchase(id, 'fulfill');
