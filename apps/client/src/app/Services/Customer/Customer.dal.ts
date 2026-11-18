import { CreateCustomerInput, CustomerAccount, CustomerSeasonReport, CustomerWithBalance, DeletePreview, DeleteResult, UpdateCustomerInput } from '@seasonal-manager/shared-types';
import { deleteJson, getJson, patch, patchBody, patchJson, postJson } from '@seasonal-manager/client-utils';

export const getCustomers = (includeArchived = false) =>
  getJson<CustomerWithBalance[]>(`/api/customers${includeArchived ? '?includeArchived=true' : ''}`);

export const postCustomer = (input: CreateCustomerInput) => postJson<CustomerWithBalance>('/api/customers', input);

export const patchCustomer = (id: number, input: UpdateCustomerInput) => patchJson<CustomerWithBalance>(`/api/customers/${id}`, input);

export const getCustomerDeletePreview = (id: number) => getJson<DeletePreview>(`/api/customers/${id}/delete-preview`);

export const deleteCustomer = (id: number) => deleteJson<DeleteResult>(`/api/customers/${id}`);

export const restoreCustomer = (id: number) => patch(`/api/customers/${id}/restore`);

export const patchCustomerNotes = (id: number, notes: string | null) => patchBody(`/api/customers/${id}/notes`, { notes });

export const getSeasonPurchases = (customerId: number, seasonId: number) =>
  getJson<CustomerSeasonReport>(`/api/customers/${customerId}/purchases?seasonId=${seasonId}`);

export const getLastSeasonReport = (customerId: number, seasonId: number) =>
  getJson<CustomerSeasonReport>(`/api/customers/${customerId}/last-season-report?seasonId=${seasonId}`);

export const getCustomerAccount = (customerId: number, seasonId: number) =>
  getJson<CustomerAccount>(`/api/customers/${customerId}/account?seasonId=${seasonId}`);
