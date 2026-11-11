import { CreateProductInput, ProductRow } from '@seasonal-manager/shared-types';
import { getJson, postJson } from '../../Shared/Dal/Http';

export const getProducts = (seasonId: number, supplierId?: number) =>
  getJson<ProductRow[]>(`/api/products?seasonId=${seasonId}${supplierId ? `&supplierId=${supplierId}` : ''}`);

export const postProduct = (input: CreateProductInput) => postJson<ProductRow>('/api/products', input);
