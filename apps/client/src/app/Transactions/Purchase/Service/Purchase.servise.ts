import { UpdatePurchaseInput, ArriveLineInput, CreatePurchaseInput, PurchaseLineInput } from '@seasonal-manager/shared-types';
import {
  patchPurchaseRecord, deletePurchase, deletePurchaseLine, getPurchaseRecords, patchPurchase, patchPurchaseNotes, postArriveLine, postLineNotArriving, postPurchase, postPurchaseLine, postUndoArrival,
} from '../Dal/Purchase.dal';

export const updatePurchase = (id: number, input: UpdatePurchaseInput) => patchPurchaseRecord(id, input);
export const fetchPurchaseRecords = getPurchaseRecords;
export const createPurchase = (input: CreatePurchaseInput) => postPurchase(input);
export const activatePurchase = patchPurchase;
export const addPurchaseLine = (purchaseId: number, line: PurchaseLineInput) => postPurchaseLine(purchaseId, line);
export const removePurchaseLine = deletePurchaseLine;
export const arrivePurchaseLine = (purchaseId: number, lineId: number, input: ArriveLineInput) => postArriveLine(purchaseId, lineId, input);
export const markPurchaseLineNotArriving = postLineNotArriving;
export const savePurchaseNotes = (purchaseId: number, notes: string | null) => patchPurchaseNotes(purchaseId, notes);
export const undoPurchaseArrival = postUndoArrival;
export const removePurchase = deletePurchase;
