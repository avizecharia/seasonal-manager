import { CreateSaleInput } from '@seasonal-manager/shared-types';
import { SaleMode } from '@seasonal-manager/shared-types';
import { deleteSale, getSaleGroups, getSales, patchActivate, patchPickup, patchSaleNotes, postSale } from '../Dal/Sale.dal';

export const createSale = (input: CreateSaleInput) => postSale(input);

export const fetchSales = (seasonId: number) => getSales(seasonId);

export const fetchSaleGroups = (seasonId: number) => getSaleGroups(seasonId);

export const fetchOrders = async (seasonId: number) =>
  (await getSales(seasonId)).filter((sale) => sale.mode === SaleMode.PreOrder);

export const markOrderPickedUp = (saleId: number) => patchPickup(saleId);

export const activateOrder = (saleId: number) => patchActivate(saleId);

export const cancelOrder = (saleId: number) => deleteSale(saleId);

export const saveSaleNotes = (saleId: number, notes: string | null) => patchSaleNotes(saleId, notes);

