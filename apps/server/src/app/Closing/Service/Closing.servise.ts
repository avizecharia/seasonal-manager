import { EntityManager } from 'typeorm';
import { ensureOwned } from '../../Shared/Helpers/Ownership.helpers';
import { BadRequestException, Injectable } from '@nestjs/common';
import { ApproveClosingInput, ClosingAction, ClosingProposal, ClosingResult, boxCost } from '@seasonal-manager/shared-types';
import { BoxClosure } from '@seasonal-manager/shared-types';
import { ClosingDal } from '../Dal/Closing.dal';
import { nextSeasonDates, roundToAgorot, toClosingItem } from '../Helpers/Closing.helpers';

@Injectable()
export class ClosingService {
  constructor(private readonly dal: ClosingDal) {}

  static inTransaction(m: EntityManager): ClosingService {
    return new ClosingService(ClosingDal.inTransaction(m));
  }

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

  /** Read-only, recomputed closing outcome for a past season: what happened to its unsold boxes at closing.
   *  Recomputed from current data, so later cost edits change the loss figure. */
  async outcome(seasonId: number): Promise<ClosingResult> {
    const season = ensureOwned(await this.dal.findSeason(seasonId), 'העונה לא נמצאה');
    const { closed, kept } = await this.dal.closingOutcome(season.id);
    const spoiled = closed.filter((b) => b.closedAs === BoxClosure.Spoiled);
    return {
      kept,
      spoiled: spoiled.length,
      discarded: closed.length - spoiled.length,
      spoilageLoss: roundToAgorot(spoiled.reduce((sum, b) => sum + boxCost({ itemCount: b.itemCount, unitCost: b.goodsReceipt.unitCost, boxPrice: b.goodsReceipt.boxPrice }), 0)),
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
      ...nextSeasonDates(season),
      active: false,
    };
    const saved = await this.dal.apply({ seasonId, keepIds, spoilIds, discardIds, nextSeason: keepIds.length ? next ?? newSeason : null });
    return {
      kept: keepIds.length,
      spoiled: spoilIds.length,
      discarded: discardIds.length,
      spoilageLoss: chosen.filter((c) => c.action === ClosingAction.Spoil).reduce((sum, c) => sum + c.lossAmount, 0),
      nextSeasonName: saved?.name,
    };
  }
      }
