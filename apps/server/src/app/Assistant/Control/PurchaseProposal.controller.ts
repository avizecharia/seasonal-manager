import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Req,
} from "@nestjs/common";
import * as Joi from "joi";
import type { Request } from "express";
import type { SendProposalInput } from "@seasonal-manager/shared-types";
import { JoiValidationPipe } from "../../Shared/Helpers/JoiValidation.pipe";
import { sendProposalSchema } from "./OrderProposal.controller";
import { assertCustomerSaveRequest } from "../Helpers/CustomerSave.csrf";
import { PurchaseProposalService } from "../Service/PurchaseProposal.service";

@Controller("assistant/purchase-proposals")
export class PurchaseProposalController {
  constructor(private readonly service: PurchaseProposalService) {}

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

  /** The explicit final confirmation: the lane's only save path. The body
   * carries the reviewer's status choice (draft/active, mirroring the regular
   * purchase form's טיוטה/פעילה); same header/origin CSRF guard as the other
   * proposal-save endpoints. */
  @Post(":id/confirm")
  @HttpCode(201)
  confirm(
    @Param("id", ParseIntPipe) id: number,
    @Body(
      new JoiValidationPipe(
        Joi.object({
          status: Joi.string().valid("draft", "active").required(),
        }).prefs({ stripUnknown: false, allowUnknown: false }),
      ),
    )
    body: { status: "draft" | "active" },
    @Req() req: Request,
  ) {
    assertCustomerSaveRequest(req);
    return this.service.confirm(id, body.status);
  }

  @Get(":id/recovery")
  recover(@Param("id", ParseIntPipe) id: number) {
    return this.service.recover(id);
  }
}
