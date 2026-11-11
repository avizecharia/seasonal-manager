import { CreateSaleInput, CreatedSale, SaleRow } from '@seasonal-manager/shared-types';
import { getJson, patch, postJson } from '../../Shared/Dal/Http';

export const postSale = (input: CreateSaleInput) => postJson<CreatedSale>('/api/sales', input);

export const getSales = (seasonId: number) => getJson<SaleRow[]>(`/api/sales?seasonId=${seasonId}`);

export const patchPickup = (saleId: number) => patch(`/api/sales/${saleId}/pickup`);
