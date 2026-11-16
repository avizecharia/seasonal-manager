import { UpdatePurchaseInput, ArriveLineInput, CreatePurchaseInput, PurchaseLineInput, PurchaseLineRecord, PurchaseRecord } from '@seasonal-manager/shared-types';
import { getJson, patch, patchBody, post, postJson, remove } from '@seasonal-manager/client-utils';
import { PURCHASES_API } from '../Route/Purchase.route';

export const getPurchaseRecords = (seasonId: number) => getJson<PurchaseRecord[]>(`${PURCHASES_API}?seasonId=${seasonId}`);

export const postPurchase = (input: CreatePurchaseInput) => postJson<PurchaseRecord>(PURCHASES_API, input);

export const patchPurchase = (id: number, action: 'activate') => patch(`${PURCHASES_API}/${id}/${action}`);

export const postPurchaseLine = (purchaseId: number, line: PurchaseLineInput) =>
  postJson<PurchaseLineRecord>(`${PURCHASES_API}/${purchaseId}/lines`, line);

export const deletePurchaseLine = (purchaseId: number, lineId: number) =>
  remove(`${PURCHASES_API}/${purchaseId}/lines/${lineId}`);

export const postArriveLine = (purchaseId: number, lineId: number, input: ArriveLineInput) =>
  postJson<{ line: PurchaseLineRecord; boxesCreated: number }>(`${PURCHASES_API}/${purchaseId}/lines/${lineId}/arrive`, input);

export const postLineNotArriving = (purchaseId: number, lineId: number) =>
  post(`${PURCHASES_API}/${purchaseId}/lines/${lineId}/not-arriving`);

export const patchPurchaseNotes = (purchaseId: number, notes: string | null) =>
  patchBody(`${PURCHASES_API}/${purchaseId}/notes`, { notes });

export const postUndoArrival = (purchaseId: number, lineId: number) =>
  post(`${PURCHASES_API}/${purchaseId}/lines/${lineId}/undo-arrival`);

export const deletePurchase = (purchaseId: number) => remove(`${PURCHASES_API}/${purchaseId}`);


export const patchPurchaseRecord = (id: number, input: UpdatePurchaseInput) => patchBody(`${PURCHASES_API}/${id}`, input);
