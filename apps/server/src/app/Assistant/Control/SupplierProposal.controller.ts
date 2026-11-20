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
import type { SendProposalInput } from "@seasonal-manager/shared-types";
import { JoiValidationPipe } from "../../Shared/Helpers/JoiValidation.pipe";
import { sendProposalSchema } from "./OrderProposal.controller";
import { SupplierProposalService } from "../Service/SupplierProposal.service";

@Controller("assistant/supplier-proposals")
export class SupplierProposalController {
  constructor(private readonly service: SupplierProposalService) {}

  @Post()
  @HttpCode(201)
  create(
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

  @Get(":id")
  read(@Param("id", ParseIntPipe) id: number) {
    return this.service.read(id);
  }

  @Post(":id/messages")
  @HttpCode(201)
  send(
    @Param("id", ParseIntPipe) id: number,
    @Body(new JoiValidationPipe(sendProposalSchema)) body: SendProposalInput,
  ) {
    return this.service.send(id, body);
  }
}
