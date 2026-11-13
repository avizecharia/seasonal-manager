import { getProductBuyers } from '../Dal/Product.dal';
import { CreateProductInput, UpdateProductInput } from '@seasonal-manager/shared-types';
import { deleteProduct, getProductDeletePreview, getProducts, patchProduct, patchProductNotes, postProduct, restoreProduct } from '../Dal/Product.dal';

export const fetchProducts = (seasonId: number, supplierId?: number, includeArchived = false) => getProducts(seasonId, supplierId, includeArchived);

export const createProduct = (input: CreateProductInput) => postProduct(input);

export const updateProduct = (id: number, input: UpdateProductInput) => patchProduct(id, input);

export const fetchProductBuyers = (id: number, seasonId: number) => getProductBuyers(id, seasonId);

export const fetchProductDeletePreview = (id: number) => getProductDeletePreview(id);

export const removeProduct = (id: number) => deleteProduct(id);

export const restoreArchivedProduct = (id: number) => restoreProduct(id);

export const saveProductNotes = (id: number, notes: string | null) => patchProductNotes(id, notes);
