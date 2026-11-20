import { ProductBuyer, ProductBuyers, ProductRow } from '@seasonal-manager/shared-types';
import { ProductEntity } from '../../entities/entities';

export const toProductRow = (product: ProductEntity): ProductRow => ({
  id: product.id,
  categoryId: product.categoryId,
  supplierId: product.supplierId,
  supplierName: product.supplier.name,
  name: product.name,
  species: product.species ?? undefined,
  grade: product.grade ?? undefined,
  carryOver: product.carryOver,
  basePrice: product.basePrice,
  purchaseCost: product.purchaseCost ?? null,
  alertThreshold: product.alertThreshold ?? 0,
  notes: product.notes ?? null,
  archivedAt: product.archivedAt ?? null,
});

const roundToAgorot = (amount: number) => Math.round(amount * 100) / 100;

export const toProductBuyers = (product: ProductEntity, seasonName: string, buyers: ProductBuyer[]): ProductBuyers => ({
  productId: product.id,
  productName: product.name,
  seasonName,
  totalQuantity: buyers.reduce((sum, b) => sum + b.quantity, 0),
  totalAmount: roundToAgorot(buyers.reduce((sum, b) => sum + b.amount, 0)),
  buyers: buyers.map((b) => ({ ...b, amount: roundToAgorot(b.amount) })),
});
