import { Controller, Get } from '@nestjs/common';
import { SEASON_ROUTE } from '../Route/Season.route';
import { SeasonService } from '../Service/Season.servise';

@Controller(SEASON_ROUTE)
export class SeasonController {
  constructor(private readonly service: SeasonService) {}

  @Get()
  list() {
    return this.service.list();
  }
}
