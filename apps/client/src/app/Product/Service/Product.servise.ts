import { getProducts } from '../Dal/Product.dal';

export const fetchProducts = (seasonId: number) => getProducts(seasonId);
