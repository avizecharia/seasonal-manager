import { Product } from '@seasonal-manager/shared-types';
import { getJson } from '../../Shared/Dal/Http';

export const getProducts = (seasonId: number) => getJson<Product[]>(`/api/products?seasonId=${seasonId}`);
