import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { UpdatePurchaseInput, updatePurchaseSchema, ArriveLineInput, CreatePurchaseInput, PurchaseLineInput, UpdateNotesInput, arriveLineSchema, createPurchaseSchema, purchaseLineSchema, updateNotesSchema } from '@seasonal-manager/shared-types';
import { idParam, lineIdParam, seasonQuery } from '../../../Shared/Helpers/SeasonQuery.helpers';
import { JoiValidationPipe } from '../../../Shared/Helpers/JoiValidation.pipe';
import { normalizeNotes } from '../../../Shared/Helpers/Notes.helpers';
import { PURCHASE_ROUTE } from '../Route/Purchase.route';
import { PurchaseService } from '../Service/Purchase.servise';

@Controller(PURCHASE_ROUTE)
export class PurchaseController {
  constructor(private readonly service: PurchaseService) {}

  @Get()
  list(@Query(seasonQuery) q: { seasonId: number }) {
    return this.service.list(q.seasonId);
  }

  @Post()
  @HttpCode(201)
  create(@Body(new JoiValidationPipe(createPurchaseSchema)) body: CreatePurchaseInput) {
    return this.service.create(body);
  }

  @Patch(':id')
  update(@Param(idParam) p: { id: number }, @Body(new JoiValidationPipe(updatePurchaseSchema)) body: UpdatePurchaseInput) { return this.service.update(p.id, body); }

  @Patch(':id/notes')
  @HttpCode(204)
  setNotes(@Param(idParam) p: { id: number }, @Body(new JoiValidationPipe(updateNotesSchema)) body: UpdateNotesInput) {
    return this.service.setNotes(p.id, normalizeNotes(body.notes));
  }

  @Patch(':id/activate')
  @HttpCode(204)
  activate(@Param(idParam) p: { id: number }) {
    return this.service.activate(p.id);
  }

  @Post(':id/lines')
  @HttpCode(201)
  addLine(@Param(idParam) p: { id: number }, @Body(new JoiValidationPipe(purchaseLineSchema)) body: PurchaseLineInput) {
    return this.service.addLine(p.id, body);
  }

  @Delete(':id/lines/:lineId')
  @HttpCode(204)
  removeLine(@Param(idParam) p: { id: number }, @Param(lineIdParam) l: { lineId: number }) {
    return this.service.removeLine(p.id, l.lineId);
  }

  @Post(':id/lines/:lineId/arrive')
  @HttpCode(201)
  arriveLine(@Param(idParam) p: { id: number }, @Param(lineIdParam) l: { lineId: number }, @Body(new JoiValidationPipe(arriveLineSchema)) body: ArriveLineInput) {
    return this.service.arriveLine(p.id, l.lineId, body);
  }

  @Post(':id/lines/:lineId/undo-arrival')
  @HttpCode(204)
  undoArrival(@Param(idParam) p: { id: number }, @Param(lineIdParam) l: { lineId: number }) {
    return this.service.undoArrival(p.id, l.lineId);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param(idParam) p: { id: number }) {
    return this.service.remove(p.id);
  }

  @Post(':id/lines/:lineId/not-arriving')
  @HttpCode(204)
  markLineNotArriving(@Param(idParam) p: { id: number }, @Param(lineIdParam) l: { lineId: number }) {
    return this.service.markLineNotArriving(p.id, l.lineId);
  }
}
