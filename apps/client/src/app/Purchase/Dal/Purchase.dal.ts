import { CreatePurchaseInput, PurchaseRecord } from '@seasonal-manager/shared-types';
import { getJson, patchJson, postJson } from '../../Shared/Dal/Http';
import { PURCHASES_API } from '../Route/Purchase.route';

export const getPurchaseRecords = (seasonId: number) => getJson<PurchaseRecord[]>(`${PURCHASES_API}?seasonId=${seasonId}`);

export const postPurchase = (input: CreatePurchaseInput) => postJson<PurchaseRecord>(PURCHASES_API, input);

export const patchPurchase = (id: number, action: 'activate' | 'fulfill') => patchJson(`${PURCHASES_API}/${id}/${action}`, {});
