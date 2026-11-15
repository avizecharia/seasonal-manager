import { CreateSaleInput, groupSaleRows } from '@seasonal-manager/shared-types';
import { deleteSaleGroup, getSaleGroups, getSales, patchGroupActivate, patchGroupPickup, patchSaleNotes, postSale } from '../Dal/Sale.dal';

export const createSale = (input: CreateSaleInput) => postSale(input);

export const fetchSales = (seasonId: number) => getSales(seasonId);

export const fetchSaleGroups = (seasonId: number) => getSaleGroups(seasonId);

/** Every order and sale of the season (drafts included), one entry per transaction. */
export const fetchOrderGroups = async (seasonId: number) => groupSaleRows(await getSales(seasonId));

/** Group actions take the id of any row of the transaction; the server changes all its rows together. */
export const markOrderPickedUp = (saleId: number) => patchGroupPickup(saleId);

export const activateOrder = (saleId: number) => patchGroupActivate(saleId);

export const cancelOrder = (saleId: number) => deleteSaleGroup(saleId);

export const saveSaleNotes = (saleId: number, notes: string | null) => patchSaleNotes(saleId, notes);

