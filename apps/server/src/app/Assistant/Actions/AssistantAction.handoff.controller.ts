import { Body, Controller, Param, ParseIntPipe, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import Joi from 'joi';
import { JoiValidationPipe } from '../../Shared/Helpers/JoiValidation.pipe';
import { assertCustomerSaveRequest } from '../Helpers/CustomerSave.csrf';
import { AssistantActionHandoffService, DraftHandoffRequest } from './AssistantAction.handoff.service';
@Controller('assistant/actions/from-proposal')
export class AssistantActionHandoffController {
  constructor(private readonly handoff: AssistantActionHandoffService) {}
  @Post(':conversation/review')
  review(@Req() req: Request, @Param('conversation', ParseIntPipe) conversation: number,
    @Body(new JoiValidationPipe(Joi.object({ revision: Joi.number().integer().min(0).max(80).required(), requestId: Joi.string().guid({ version: 'uuidv4' }).required(), status: Joi.string().valid('draft','active') }).prefs({ allowUnknown: false, stripUnknown: false }))) body: DraftHandoffRequest) {
    assertCustomerSaveRequest(req);
    return this.handoff.prepare(conversation, body);
  }
}
