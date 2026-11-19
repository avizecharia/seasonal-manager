import { Body, Controller, ForbiddenException, Get, Param, ParseIntPipe, Post, Req, UseFilters } from '@nestjs/common';
import { Request } from 'express';
import Joi from 'joi';
import { JoiValidationPipe } from '../../Shared/Helpers/JoiValidation.pipe';
import { CustomerConfirmationService } from '../Service/CustomerConfirmation.service';
import { ConfirmationErrors } from './ProposalConfirmation.controller';
const strict = { allowUnknown: false, stripUnknown: false };
@Controller('assistant/customer-save')
@UseFilters(ConfirmationErrors)
export class CustomerConfirmationController {
  constructor(private readonly service: CustomerConfirmationService) {}
  private csrf(req: Request) {
    if (req.headers['x-proposal-request'] !== '1' || !req.is('application/json')) throw new ForbiddenException();
    if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host && !(process.env['NODE_ENV'] === 'test' && req.headers.origin === 'http://127.0.0.1:4290')) throw new ForbiddenException();
  }
  @Get(':id') recover(@Param('id', ParseIntPipe) id: number) { return this.service.recover(id); }
  @Post(':id/review') review(@Req() req: Request, @Param('id', ParseIntPipe) id: number,
    @Body(new JoiValidationPipe(Joi.object({ revision: Joi.number().integer().min(0).max(80).required() }).prefs(strict))) body: {revision:number}) {
    this.csrf(req); return this.service.review(id, body.revision);
  }
  @Post(':id/commit') commit(@Req() req: Request, @Param('id', ParseIntPipe) id: number,
    @Body(new JoiValidationPipe(Joi.object({ confirmationId: Joi.string().guid({version:'uuidv4'}).required(), fingerprint: Joi.string().hex().length(64).required() }).prefs(strict))) body: {confirmationId:string;fingerprint:string}) {
    this.csrf(req); return this.service.commit(id, body.confirmationId, body.fingerprint);
  }
}
