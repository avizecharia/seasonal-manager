import { Injectable, NotFoundException } from '@nestjs/common';
import { SeasonSummary } from '@seasonal-manager/shared-types';
import { SummaryDal } from '../Dal/Summary.dal';
import { toSeasonSummary } from '../Helpers/Summary.helpers';

@Injectable()
export class SummaryService {
  constructor(private readonly dal: SummaryDal) {}

  async get(seasonId: number): Promise<SeasonSummary> {
    if (!(await this.dal.seasonExists(seasonId))) throw new NotFoundException('העונה לא נמצאה');
    return toSeasonSummary(seasonId, await this.dal.totals(seasonId));
  }
}
