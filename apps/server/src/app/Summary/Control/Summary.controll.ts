import { Controller, Get, Query } from '@nestjs/common';
import { seasonQuery } from '../../Shared/Helpers/SeasonQuery.helpers';

import { SummaryService } from '../Service/Summary.servise';

@Controller('summary')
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
