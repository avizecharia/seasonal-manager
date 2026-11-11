import { CreateSaleInput } from '@seasonal-manager/shared-types';
import { postSale } from '../Dal/Sale.dal';

export const createSale = (input: CreateSaleInput) => postSale(input);
