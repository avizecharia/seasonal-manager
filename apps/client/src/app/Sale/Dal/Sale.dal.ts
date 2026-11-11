import { CreateSaleInput, CreatedSale } from '@seasonal-manager/shared-types';
import { postJson } from '../../Shared/Dal/Http';

export const postSale = (input: CreateSaleInput) => postJson<CreatedSale>('/api/sales', input);
