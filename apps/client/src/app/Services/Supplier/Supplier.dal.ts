import { CreateSupplierInput, DeletePreview, DeleteResult, Supplier, SupplierSettlement, UpdateSupplierInput } from '@seasonal-manager/shared-types';
import { deleteJson, getJson, patch, patchBody, patchJson, postJson } from '@seasonal-manager/client-utils';

export const getSuppliers = (includeArchived = false) => getJson<Supplier[]>(`/api/suppliers${includeArchived ? '?includeArchived=true' : ''}`);

export const getSettlements = (includeArchived = false) =>
  getJson<SupplierSettlement[]>(`/api/suppliers/settlements${includeArchived ? '?includeArchived=true' : ''}`);

export const postSupplier = (input: CreateSupplierInput) => postJson<Supplier>('/api/suppliers', input);

export const patchSupplier = (id: number, input: UpdateSupplierInput) => patchJson<Supplier>(`/api/suppliers/${id}`, input);

export const getSupplierDeletePreview = (id: number) => getJson<DeletePreview>(`/api/suppliers/${id}/delete-preview`);

export const deleteSupplier = (id: number) => deleteJson<DeleteResult>(`/api/suppliers/${id}`);

export const restoreSupplier = (id: number) => patch(`/api/suppliers/${id}/restore`);

export const patchSupplierNotes = (id: number, notes: string | null) => patchBody(`/api/suppliers/${id}/notes`, { notes });
