import { BoxClosure } from '@seasonal-manager/shared-types';
import { ClosingService } from '../Closing/Service/Closing.servise';
import { ClosingDal } from '../Closing/Dal/Closing.dal';

const box = (id: number, closedAs: BoxClosure, itemCount: number, unitCost: number | null) =>
  ({ id, closedAs, itemCount, goodsReceipt: { unitCost } }) as never;

const dalWith = (over: Partial<Record<'findSeason' | 'closingOutcome', jest.Mock>>) =>
  ({ findSeason: jest.fn(async () => ({ id: 3, name: 'עונת 2025' })), closingOutcome: jest.fn(async () => ({ closed: [], kept: 0 })), ...over }) as unknown as ClosingDal;

describe('תוצאת סגירה להיסטוריה (חישוב מחדש)', () => {
  it('סופר שמורים/התקלקלו/הושלכו ומחשב הפסד קלקול מהעלות הנוכחית', async () => {
    const dal = dalWith({
      closingOutcome: jest.fn(async () => ({
        kept: 5,
        closed: [box(1, BoxClosure.Spoiled, 10, 2.5), box(2, BoxClosure.Spoiled, 4, null), box(3, BoxClosure.Discarded, 7, 3)],
      })),
    });
    const result = await new ClosingService(dal).outcome(3);
    expect(result).toEqual({ kept: 5, spoiled: 2, discarded: 1, spoilageLoss: 25 });
  });

  it('עונה בלי סגירה מחזירה אפסים', async () => {
    const result = await new ClosingService(dalWith({})).outcome(3);
    expect(result).toEqual({ kept: 0, spoiled: 0, discarded: 0, spoilageLoss: 0 });
  });

  it('עונה של משתמש אחר נזרקת כלא נמצאה', async () => {
    const dal = dalWith({ findSeason: jest.fn(async () => null) });
    await expect(new ClosingService(dal).outcome(3)).rejects.toThrow('העונה לא נמצאה');
  });
});
