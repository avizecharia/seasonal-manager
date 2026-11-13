import { ensureOwned } from '../../Shared/Helpers/Ownership.helpers';
import { Injectable } from '@nestjs/common';
import { SeasonSummary, SummaryBreakdown } from '@seasonal-manager/shared-types';
import { SummaryDal } from '../Dal/Summary.dal';
import { toSeasonSummary } from '../Helpers/Summary.helpers';

@Injectable()
export class SummaryService {
  constructor(private readonly dal: SummaryDal) {}

  async get(seasonId: number): Promise<SeasonSummary> {
    ensureOwned(await this.dal.seasonExists(seasonId), 'העונה לא נמצאה');
    return toSeasonSummary(seasonId, await this.dal.totals(seasonId));
  }

  async breakdown(seasonId: number): Promise<SummaryBreakdown> {
    ensureOwned(await this.dal.seasonExists(seasonId), 'העונה לא נמצאה');
    return this.dal.breakdown(seasonId);
  }
}

