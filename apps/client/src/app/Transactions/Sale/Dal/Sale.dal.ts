import { CreateSaleInput, CreatedSale, SaleGroupRow, SaleRow } from '@seasonal-manager/shared-types';
import { getJson, patch, patchBody, postJson, remove } from '@seasonal-manager/client-utils';

export const postSale = (input: CreateSaleInput) => postJson<CreatedSale>('/api/sales', input);

export const getSales = (seasonId: number) => getJson<SaleRow[]>(`/api/sales?seasonId=${seasonId}`);

export const getSaleGroups = (seasonId: number) => getJson<SaleGroupRow[]>(`/api/sales/groups?seasonId=${seasonId}`);

export const patchPickup = (saleId: number) => patch(`/api/sales/${saleId}/pickup`);

export const patchActivate = (saleId: number) => patch(`/api/sales/${saleId}/activate`);

export const patchGroupPickup = (saleId: number) => patch(`/api/sales/${saleId}/group/pickup`);

export const patchGroupActivate = (saleId: number) => patch(`/api/sales/${saleId}/group/activate`);

export const deleteSaleGroup = (saleId: number) => remove(`/api/sales/${saleId}/group`);

export const deleteSale = (saleId: number) => remove(`/api/sales/${saleId}`);

/** Notes apply to the whole transaction group server-side. */
export const patchSaleNotes = (saleId: number, notes: string | null) => patchBody(`/api/sales/${saleId}/notes`, { notes });

