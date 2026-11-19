import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  ParseIntPipe,
  Req,
  ForbiddenException,
  UseFilters,
  Catch,
  ExceptionFilter,
  ArgumentsHost,
  HttpException,
} from "@nestjs/common";
import { Request, Response } from "express";
import * as Joi from "joi";
import { JoiValidationPipe } from "../../Shared/Helpers/JoiValidation.pipe";
import { ProposalConfirmationService } from "../Service/ProposalConfirmation.service";
const strict = { allowUnknown: false, stripUnknown: false };
/** Error body never exposes manifests, SQL, business IDs, or database details. */
@Catch()
export class ConfirmationErrors implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const r = host.switchToHttp().getResponse<Response>();
    const status = error instanceof HttpException ? error.getStatus() : 409;
    r.status(status).json({
      statusCode: status,
      message: "proposal_save_unavailable",
    });
  }
}
@Controller("assistant/proposal-save")
@UseFilters(ConfirmationErrors)
export class ProposalConfirmationController {
  constructor(private readonly service: ProposalConfirmationService) {}
  private csrf(req: Request) {
    if (
      req.headers["x-proposal-request"] !== "1" ||
      !req.is("application/json")
    )
      throw new ForbiddenException();
    const origin = req.headers.origin;
    if (
      origin &&
      new URL(origin).host !== req.headers.host &&
      origin !== "https://seasonal-manager-dev.netlify.app" &&
      !(
        process.env["NODE_ENV"] === "test" && origin === "http://127.0.0.1:4279"
      )
    )
      throw new ForbiddenException();
  }
  @Get("status") status() {
    return this.service.status();
  }
  @Post(":id/review") review(
    @Req() req: Request,
    @Param("id", ParseIntPipe) id: number,
    @Body(
      new JoiValidationPipe(
        Joi.object({
          revision: Joi.number().integer().min(0).max(80).required(),
          action: Joi.string().valid("draft", "active").required(),
        }).prefs(strict),
      ),
    )
    body: { revision: number; action: "draft" | "active" },
  ) {
    this.csrf(req);
    return this.service.review(id, body.revision, body.action);
  }
  @Post(":id/commit") commit(
    @Req() req: Request,
    @Param("id", ParseIntPipe) id: number,
    @Body(
      new JoiValidationPipe(
        Joi.object({
          confirmationId: Joi.string().guid({ version: "uuidv4" }).required(),
          fingerprint: Joi.string().hex().length(64).required(),
        }).prefs(strict),
      ),
    )
    body: { confirmationId: string; fingerprint: string },
  ) {
    this.csrf(req);
    return this.service.commit(id, body.confirmationId, body.fingerprint);
  }
  @Post(":id/recover") recover(
    @Req() req: Request,
    @Param("id", ParseIntPipe) id: number,
    @Body(new JoiValidationPipe(Joi.object({}).prefs(strict)))
    body: Record<string, never>,
  ) {
    void body;
    this.csrf(req);
    return this.service.recover(id);
  }
  @Get(":id/saved-order") target(@Param("id", ParseIntPipe) id: number) {
    return this.service.target(id);
  }
    }
