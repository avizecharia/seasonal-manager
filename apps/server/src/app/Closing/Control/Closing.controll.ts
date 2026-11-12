import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { ApproveClosingInput, approveClosingSchema } from '@seasonal-manager/shared-types';
import { JoiValidationPipe } from '../../Shared/Helpers/JoiValidation.pipe';
import { seasonQuery } from '../../Shared/Helpers/SeasonQuery.helpers';
import { CLOSING_ROUTE } from '../Route/Closing.route';
import { ClosingService } from '../Service/Closing.servise';

@Controller(CLOSING_ROUTE)
export class ClosingController {
  constructor(private readonly service: ClosingService) {}

  @Get()
  proposal(@Query(seasonQuery) q: { seasonId: number }) {
    return this.service.proposal(q.seasonId);
  }

  @Post()
  @HttpCode(201)
  approve(@Body(new JoiValidationPipe(approveClosingSchema)) body: ApproveClosingInput) {
    return this.service.approve(body);
  }
}
