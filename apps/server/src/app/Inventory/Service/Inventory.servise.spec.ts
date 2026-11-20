import { InventoryService } from './Inventory.servise';
import { InventoryDal } from '../Dal/Inventory.dal';
import { AssistantLowStockDal } from '../../Assistant/Dal/AssistantLowStock.dal';

describe('InventoryService.lowStock', () => {
  const dal = { findBySeason: jest.fn(), soldBoxIds: jest.fn(), findReservedBySeason: jest.fn(), latestPurchaseCosts: jest.fn() } as unknown as InventoryDal;
  const lowStockDal = { seasonExists: jest.fn(), lowStock: jest.fn() } as unknown as AssistantLowStockDal;
  const service = new InventoryService(dal, lowStockDal);

  beforeEach(() => jest.clearAllMocks());

  it('returns [] without touching the canonical query when the season is not the caller\'s', async () => {
    (lowStockDal.seasonExists as jest.Mock).mockResolvedValue(false);
    await expect(service.lowStock(999)).resolves.toEqual([]);
    expect(lowStockDal.lowStock).not.toHaveBeenCalled();
  });

  it('delegates to the canonical low-stock query for an owned season', async () => {
    (lowStockDal.seasonExists as jest.Mock).mockResolvedValue(true);
    const rows = [{ productName: 'עגבניות', speciesLabel: null, gradeLabel: 'א', availableBoxes: 0, threshold: 0 }];
    (lowStockDal.lowStock as jest.Mock).mockResolvedValue(rows);
    await expect(service.lowStock(10)).resolves.toEqual(rows);
    expect(lowStockDal.lowStock).toHaveBeenCalledWith(10);
  });
});
