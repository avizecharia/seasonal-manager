export const PURCHASES_API = '/api/purchases';
export const PURCHASES_PATH = (id: number | string = ':id') => `/season/${id}/purchases`;
export const PURCHASE_DOC_PATH = (seasonId: number | string = ':id', purchaseId: number | string = ':purchaseId') => `/season/${seasonId}/purchases/${purchaseId}/doc`;
