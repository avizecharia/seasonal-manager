import { GoodsType, OrderStatus, SaleMode } from '@seasonal-manager/shared-types';
import { CustomerEntity, ProductEntity, SaleEntity, SeasonEntity, SupplierEntity, BoxEntity, PurchaseEntity, PaymentEntity } from '../../entities/entities';

// Shared offline fixture: the REAL dev dummy rows of owner 11 (read-only queries 22:40-22:51), in-memory. Test-only.
export const season = { id: 13, name: 'UIQA קטגוריה 2026', categoryId: 10, userId: 11 };
export const customer = { id: 17, name: 'UIQA לקוח', userId: 11, archivedAt: null };
export const supplier = { id: 10, name: 'UIQA ספק', userId: 11, archivedAt: null };
export const product = { id: 14, name: 'UIQA ענבים', supplierId: 10, categoryId: 10, basePrice: 12, userId: 11 };
export const box = { id: 5, productId: 14, seasonId: 13, userId: 11, itemCount: 10, product, goodsReceipt: { type: GoodsType.Regular } };
// Real dev dummy data (read-only query 22:40): order 130 = on_spot active, order 132 = pre_order active and ALREADY PICKED UP, both customer 17.
export const spot = { id: 130, customerId: 17, customer, mode: SaleMode.OnSpot, seasonId: 13, userId: 11, transactionId: 't-spot', boxId: 5, box, status: OrderStatus.Active, pickedUp: false };
export const preOrder = { id: 132, customerId: 17, customer, mode: SaleMode.PreOrder, seasonId: 13, userId: 11, transactionId: 't-pre', boxId: 5, box, status: OrderStatus.Active, pickedUp: true };
// Parity with the real dev dummy rows of owner 11 (read-only query 22:43): all customers, suppliers, products, seasons.
export const realCustomers = [{ id: 13, name: 'לקוח דמה', userId: 11, archivedAt: null }, customer, { id: 24, name: 'UIQA דנה Cohen', userId: 11, archivedAt: null }];
export const realSuppliers = [{ id: 8, name: 'ספק דמה', userId: 11, archivedAt: null }, supplier, { id: 18, name: 'UIQA ספק Fresh Farm', userId: 11, archivedAt: null }];
export const realProducts = [{ id: 9, name: 'ענב דמה', supplierId: 8, categoryId: 8, userId: 11 }, product, { id: 15, name: 'UIQA תפוזים', supplierId: 10, categoryId: 11, userId: 11 }, { id: 24, name: 'UIQA Kiwi', supplierId: 18, categoryId: 10, userId: 11 }];
// Real purchases / payments of owner 11 (read-only query 22:51), so existing records are in the fixture, not an empty list.
export const pl = (id: number, purchaseId: number, productId: number, boxCount: number, itemsPerBox: number, arrivedBoxCount: number, unitCost: number | null, boxPrice: number | null) => ({ id, userId: 11, purchaseId, productId, product: realProducts.find(p => p.id === productId), boxCount, itemsPerBox, arrivedBoxCount, unitCost, boxPrice });
export const pur = (id: number, seasonId: number, status: string, lines: unknown[], revision: number) => ({ id, userId: 11, supplierId: 10, supplier, seasonId, type: GoodsType.Regular, status, consignmentPercent: null, revision, lines });
export const realPurchases = [pur(16, 13, 'fulfilled', [pl(19, 16, 14, 5, 20, 5, null, 100)], 2), pur(17, 13, 'active', [pl(20, 17, 14, 4, 10, 0, 3, null)], 1), pur(18, 14, 'fulfilled', [pl(21, 18, 15, 3, 10, 3, 2, null)], 2), pur(19, 13, 'fulfilled', [pl(22, 19, 14, 2, 10, 2, null, 70)], 2), pur(22, 13, 'active', [pl(27, 22, 14, 3, 10, 0, 5, null)], 3), pur(27, 13, 'draft', [pl(35, 27, 14, 2, 10, 0, null, 60)], 1)];
export const pay = (id: number, customerId: number | null, supplierId: number | null, method: string, amount: number, dueDate: number | null, redeemedAt: number | null) => ({ id, userId: 11, customerId, supplierId, seasonId: 13, method, amount, paidAt: 1795219200000, dueDate, redeemedAt });
export const realPayments = [pay(8, 17, null, 'cash', 300, null, null), pay(9, 17, null, 'check', 200, 1797292800000, 1795286185138), pay(10, null, 10, 'cash', 200, null, null), pay(11, 17, null, 'check', 50, 1799539200000, 1795707722493), pay(14, 17, null, 'cash', 50, null, null), pay(16, null, 10, 'cash', 30, null, null)];
export const other = { id: 99, name: 'UIQA דמה אחר', userId: 11, archivedAt: null };
export const openPre = { id: 140, customerId: 17, customer: other, mode: SaleMode.PreOrder, seasonId: 13, userId: 11, transactionId: 't-open', boxId: 5, box, status: OrderStatus.Active, pickedUp: false };
export function fakeDs(sales: unknown[] = [spot, preOrder]) {
  const data = new Map<unknown, unknown[]>([[SeasonEntity, [{ id: 10, name: 'עונת דמה 2026', categoryId: 8, userId: 11 }, season, { id: 14, name: 'UIQA סגירה 2027', categoryId: 11, userId: 11 }, { id: 15, name: 'UIQA סגירה 2028', categoryId: 11, userId: 11 }]], [CustomerEntity, realCustomers], [SupplierEntity, realSuppliers], [ProductEntity, realProducts], [BoxEntity, [box]], [SaleEntity, sales], [PurchaseEntity, realPurchases], [PaymentEntity, realPayments]]);
  const m = { find: (async (entity: unknown, opts?: { where?: { mode?: unknown } }) => (data.get(entity) ?? []).filter(r => opts?.where?.mode === undefined || (r as { mode?: unknown }).mode === undefined || (r as { mode?: unknown }).mode === opts.where.mode)), findOne: (async () => null), query: (async () => []), createQueryBuilder: (()=>undefined) };
  const ds = { ...m, manager: m } as never;
  return ds;
}
