import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Post } from "@nestjs/common";
import Joi from "joi";
import type { SendProposalInput } from "@seasonal-manager/shared-types";
import { JoiValidationPipe } from "../../Shared/Helpers/JoiValidation.pipe";
import { sendProposalSchema } from "./OrderProposal.controller";
import { CustomerProposalService } from "../Service/CustomerProposal.service";
@Controller('assistant/customer-proposals')
export class CustomerProposalController {
  constructor(private readonly service: CustomerProposalService) {}
  @Get('status') status() { return this.service.status(); }
  @Post() @HttpCode(201) create(@Body(new JoiValidationPipe(Joi.object({}).prefs({ stripUnknown: false, allowUnknown: false }))) _body: Record<string, never>) { return this.service.create(); }
  @Get(':id') read(@Param('id', ParseIntPipe) id: number) { return this.service.read(id); }
  @Post(':id/messages') @HttpCode(201) send(@Param('id', ParseIntPipe) id: number,
    @Body(new JoiValidationPipe(sendProposalSchema)) body: SendProposalInput) { return this.service.send(id, body); }
}
