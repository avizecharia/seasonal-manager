import { ProductRow } from '@seasonal-manager/shared-types';
import { ProductEntity } from '../../entities/entities';

export const toProductRow = (product: ProductEntity): ProductRow => ({
  id: product.id,
  categoryId: product.categoryId,
  supplierId: product.supplierId,
  supplierName: product.supplier.name,
  name: product.name,
  species: product.species ?? undefined,
  grade: product.grade ?? undefined,
  moisture: product.moisture,
  basePrice: product.basePrice,
});
