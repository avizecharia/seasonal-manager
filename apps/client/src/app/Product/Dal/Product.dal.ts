import { CreateProductInput, DeletePreview, DeleteResult, ProductBuyers, ProductRow, UpdateProductInput } from '@seasonal-manager/shared-types';
import { deleteJson, getJson, patch, patchBody, patchJson, postJson } from '@seasonal-manager/client-utils';

export const getProducts = (seasonId: number, supplierId?: number, includeArchived = false) =>
  getJson<ProductRow[]>(`/api/products?seasonId=${seasonId}${supplierId ? `&supplierId=${supplierId}` : ''}${includeArchived ? '&includeArchived=true' : ''}`);

export const postProduct = (input: CreateProductInput) => postJson<ProductRow>('/api/products', input);

export const patchProduct = (id: number, input: UpdateProductInput) => patchJson<ProductRow>(`/api/products/${id}`, input);

export const getProductBuyers = (id: number, seasonId: number) =>
  getJson<ProductBuyers>(`/api/products/${id}/buyers?seasonId=${seasonId}`);

export const getProductDeletePreview = (id: number) => getJson<DeletePreview>(`/api/products/${id}/delete-preview`);

export const deleteProduct = (id: number) => deleteJson<DeleteResult>(`/api/products/${id}`);

export const restoreProduct = (id: number) => patch(`/api/products/${id}/restore`);

export const patchProductNotes = (id: number, notes: string | null) => patchBody(`/api/products/${id}/notes`, { notes });
