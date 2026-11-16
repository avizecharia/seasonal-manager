import { CreateCustomerInput, UpdateCustomerInput } from '@seasonal-manager/shared-types';
import {
  deleteCustomer, getCustomerAccount, getCustomerDeletePreview, getCustomers, getSeasonPurchases, getLastSeasonReport, patchCustomer, patchCustomerNotes, postCustomer, restoreCustomer,
} from '../Dal/Customer.dal';

export const fetchCustomers = (includeArchived = false) => getCustomers(includeArchived);

export const createCustomer = (input: CreateCustomerInput) => postCustomer(input);

export const updateCustomer = (id: number, input: UpdateCustomerInput) => patchCustomer(id, input);

export const fetchCustomerDeletePreview = (id: number) => getCustomerDeletePreview(id);

export const removeCustomer = (id: number) => deleteCustomer(id);

export const restoreArchivedCustomer = (id: number) => restoreCustomer(id);

export const saveCustomerNotes = (id: number, notes: string | null) => patchCustomerNotes(id, notes);

export const fetchLastSeasonReport = (customerId: number, seasonId: number) => getLastSeasonReport(customerId, seasonId);

export const fetchSeasonPurchases = (customerId: number, seasonId: number) => getSeasonPurchases(customerId, seasonId);

export const fetchCustomerAccount = (customerId: number, seasonId: number) => getCustomerAccount(customerId, seasonId);
