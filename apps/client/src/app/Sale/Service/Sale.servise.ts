import { CreateSaleInput } from '@seasonal-manager/shared-types';
import { SaleMode } from '@seasonal-manager/shared-types';
import { deleteSale, getSales, patchPickup, postSale } from '../Dal/Sale.dal';

export const createSale = (input: CreateSaleInput) => postSale(input);

export const fetchSales = (seasonId: number) => getSales(seasonId);

export const fetchOrders = async (seasonId: number) =>
  (await getSales(seasonId)).filter((sale) => sale.mode === SaleMode.PreOrder);

export const markOrderPickedUp = (saleId: number) => patchPickup(saleId);

export const cancelOrder = (saleId: number) => deleteSale(saleId);
