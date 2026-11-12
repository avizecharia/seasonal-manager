import { CreateProductInput, ProductBuyers, ProductRow, UpdateProductInput } from '@seasonal-manager/shared-types';
import { getJson, patchJson, postJson } from '@seasonal-manager/client-utils';

export const getProducts = (seasonId: number, supplierId?: number) =>
  getJson<ProductRow[]>(`/api/products?seasonId=${seasonId}${supplierId ? `&supplierId=${supplierId}` : ''}`);

export const postProduct = (input: CreateProductInput) => postJson<ProductRow>('/api/products', input);

export const patchProduct = (id: number, input: UpdateProductInput) => patchJson<ProductRow>(`/api/products/${id}`, input);

export const getProductBuyers = (id: number, seasonId: number) =>
  getJson<ProductBuyers>(`/api/products/${id}/buyers?seasonId=${seasonId}`);

