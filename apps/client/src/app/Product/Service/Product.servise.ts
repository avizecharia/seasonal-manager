import { CreateProductInput } from '@seasonal-manager/shared-types';
import { getProducts, postProduct } from '../Dal/Product.dal';

export const fetchProducts = (seasonId: number, supplierId?: number) => getProducts(seasonId, supplierId);

export const createProduct = (input: CreateProductInput) => postProduct(input);
