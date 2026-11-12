import { ensureOwned } from '../../Shared/Helpers/Ownership.helpers';
import { BadRequestException, Injectable } from '@nestjs/common';
import { ApproveClosingInput, ClosingAction, ClosingProposal, ClosingResult } from '@seasonal-manager/shared-types';
import { ClosingDal } from '../Dal/Closing.dal';
import { addOneYearToDate, toClosingItem } from '../Helpers/Closing.helpers';

@Injectable()
export class ClosingService {
  constructor(private readonly dal: ClosingDal) {}

  private async load(seasonId: number) {
    const season = ensureOwned(await this.dal.findSeason(seasonId), 'העונה לא נמצאה');
    return { season, next: await this.dal.findNextSeason(season), boxes: await this.dal.findOpenBoxes(seasonId) };
  }

  async proposal(seasonId: number): Promise<ClosingProposal> {
    const { season, next, boxes } = await this.load(seasonId);
    return {
      seasonId,
      seasonName: season.name,
      nextSeasonName: next?.name ?? `${season.category.name} ${season.year + 1}`,
      nextSeasonExists: !!next,
      items: boxes.map(toClosingItem),
    };
  }

  async approve({ seasonId, boxIds }: ApproveClosingInput): Promise<ClosingResult> {
    const { season, next, boxes } = await this.load(seasonId);
    const items = new Map(boxes.map(toClosingItem).map((item) => [item.boxId, item]));
    if (boxIds.some((id) => !items.has(id))) throw new BadRequestException('חלק מהקרטונים אינם פתוחים לסגירה (נמכרו, הוצאו כבר או שאינם בעונה)');
    const chosen = boxIds.map((id) => items.get(id)!);
    const idsOf = (action: ClosingAction) => chosen.filter((c) => c.action === action).map((c) => c.boxId);
    const [keepIds, spoilIds, discardIds] = [ClosingAction.Keep, ClosingAction.Spoil, ClosingAction.Discard].map(idsOf);
    const newSeason = {
      categoryId: season.categoryId,
      year: season.year + 1,
      name: `${season.category.name} ${season.year + 1}`,
      startDate: addOneYearToDate(season.startDate),
      endDate: addOneYearToDate(season.endDate),
      active: false,
    };
    const saved = await this.dal.apply({ keepIds, spoilIds, discardIds, nextSeason: keepIds.length ? next ?? newSeason : null });
    return {
      kept: keepIds.length,
      spoiled: spoilIds.length,
      discarded: discardIds.length,
      spoilageLoss: chosen.filter((c) => c.action === ClosingAction.Spoil).reduce((sum, c) => sum + c.lossAmount, 0),
      nextSeasonName: saved?.name,
    };
  }
}
