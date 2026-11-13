import { Controller, Get, Query } from '@nestjs/common';
import { seasonQuery } from '../../Shared/Helpers/SeasonQuery.helpers';
import { SUMMARY_ROUTE } from '../Route/Summary.route';
import { SummaryService } from '../Service/Summary.servise';

@Controller(SUMMARY_ROUTE)
export class SummaryController {
  constructor(private readonly service: SummaryService) {}

  @Get()
  get(@Query(seasonQuery) q: { seasonId: number }) {
    return this.service.get(q.seasonId);
  }

  @Get('breakdown')
  breakdown(@Query(seasonQuery) q: { seasonId: number }) {
    return this.service.breakdown(q.seasonId);
  }
}

