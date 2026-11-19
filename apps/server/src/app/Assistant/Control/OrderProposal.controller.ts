import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
} from "@nestjs/common";
import * as Joi from "joi";
import { SendProposalInput } from "@seasonal-manager/shared-types";
import { JoiValidationPipe } from "../../Shared/Helpers/JoiValidation.pipe";
import { OrderProposalService } from "../Service/OrderProposal.service";
export const sendProposalSchema = Joi.object<SendProposalInput>({
  content: Joi.string().pattern(/\S/).max(800).required(),
  clientMessageId: Joi.string().guid({ version: "uuidv4" }).required(),
  expectedRevision: Joi.number().integer().min(0).max(80).required(),
}).prefs({ stripUnknown: false, allowUnknown: false });
@Controller("assistant/proposals")
export class OrderProposalController {
  constructor(private readonly service: OrderProposalService) {}
  @Get("status") status() {
    return this.service.status();
  }
  @Post() @HttpCode(201) create(
    @Body(
      new JoiValidationPipe(
        Joi.object({}).prefs({ stripUnknown: false, allowUnknown: false }),
      ),
    )
    _body: Record<string, never>,
  ) {
    void _body;
    return this.service.create();
  }
  @Get(":id") read(@Param("id", ParseIntPipe) id: number) {
    return this.service.read(id);
  }
  @Post(":id/messages") @HttpCode(201) send(
    @Param("id", ParseIntPipe) id: number,
    @Body(new JoiValidationPipe(sendProposalSchema)) body: SendProposalInput,
  ) {
    return this.service.send(id, body);
  }
}
