import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { CreateSeasonInput, createSeasonSchema } from '@seasonal-manager/shared-types';
import { JoiValidationPipe } from '../../Shared/Helpers/JoiValidation.pipe';
import { SEASON_ROUTE } from '../Route/Season.route';
import { SeasonService } from '../Service/Season.servise';

@Controller(SEASON_ROUTE)
export class SeasonController {
  constructor(private readonly service: SeasonService) {}

  @Get()
  list() {
    return this.service.list();
  }

  @Post()
  @HttpCode(201)
  create(@Body(new JoiValidationPipe(createSeasonSchema)) body: CreateSeasonInput) {
    return this.service.create(body);
  }
}
