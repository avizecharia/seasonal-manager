import { GoodsType, PurchaseLineStatus, PurchaseStatus } from '@seasonal-manager/shared-types';
import { Repository } from 'typeorm';
import { PurchaseService } from '../Transactions/Purchase/Service/Purchase.servise';
import { PurchaseDal, PurchaseTx } from '../Transactions/Purchase/Dal/Purchase.dal';
import { PurchaseEntity, PurchaseLineEntity, SeasonEntity, SupplierEntity } from '../entities/entities';

describe('purchase arrival Israel business date', () => {
  afterEach(() => jest.useRealTimers());
  it.each([
    ['2026-11-16T21:59:59Z', '2026-11-16'], ['2026-11-16T22:00:00Z', '2026-11-17'],
    ['2026-07-01T20:59:59Z', '2026-07-01'], ['2026-07-01T21:00:00Z', '2026-07-02'],
  ])('at %s receipt and line use %s while timestamp preserves UTC instant', async (instant, expectedDay) => {
    jest.useFakeTimers().setSystemTime(new Date(instant));
    const line = { id: 2, productId: 3, boxCount: 1, itemsPerBox: 2, unitCost: 8, arrivedBoxCount: 0, status: PurchaseLineStatus.Pending } as PurchaseLineEntity;
    const purchase = { id: 1, revision: 0, seasonId: 1, supplierId: 1, type: GoodsType.Regular, status: PurchaseStatus.Active, lines: [line] } as PurchaseEntity;
    const tx = {
      lockPurchase: jest.fn().mockResolvedValue(purchase),
      saveReceipt: jest.fn().mockResolvedValue({ id: 4 }),
      insertBoxes: jest.fn().mockResolvedValue(undefined),
      saveLine: jest.fn().mockResolvedValue(line),
      savePurchase: jest.fn().mockResolvedValue(purchase),
    };
    const dal = { transaction: (fn: (tx: PurchaseTx) => unknown) => fn(tx as unknown as PurchaseTx) } as PurchaseDal;
    const service = new PurchaseService(dal, {} as Repository<SeasonEntity>, {} as Repository<SupplierEntity>);
    expect(await service.arriveLine(1, 2, { boxCount: 1, expectedRevision: 0 })).toEqual({ boxesCreated: 1 });
    expect(tx.saveReceipt).toHaveBeenCalledWith(expect.objectContaining({ receivedAt: expectedDay, unitCost: 8 }));
    expect(line.arrivedAt).toBe(expectedDay);
    expect(purchase.fulfilledAt?.toISOString()).toBe(new Date(instant).toISOString());
    expect(tx.insertBoxes).toHaveBeenCalledWith([{ seasonId: 1, productId: 3, goodsReceiptId: 4, itemCount: 2 }]);
  });
});
