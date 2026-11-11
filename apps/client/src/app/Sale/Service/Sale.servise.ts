import { CreateSaleInput } from '@seasonal-manager/shared-types';
import { getSales, postSale } from '../Dal/Sale.dal';

export const createSale = (input: CreateSaleInput) => postSale(input);

export const fetchSales = (seasonId: number) => getSales(seasonId);
