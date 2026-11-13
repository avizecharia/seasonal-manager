import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApproveCarryOverInput, CreateExpenseInput, UpdateExpenseInput, UpdateGoodsCostInput, UpdateNotesInput, approveCarryOverSchema, createExpenseSchema, updateExpenseSchema, updateGoodsCostSchema, updateNotesSchema } from '@seasonal-manager/shared-types';
import { JoiValidationPipe } from '../../Shared/Helpers/JoiValidation.pipe';
import { normalizeNotes } from '../../Shared/Helpers/Notes.helpers';
import { idParam, seasonQuery } from '../../Shared/Helpers/SeasonQuery.helpers';
import { EXPENSE_ROUTE } from '../Route/Expense.route';
import { ExpenseService } from '../Service/Expense.servise';

@Controller(EXPENSE_ROUTE)
export class ExpenseController {
  constructor(private readonly service: ExpenseService) {}

  @Get()
  list(@Query(seasonQuery) q: { seasonId: number }) {
    return this.service.list(q.seasonId);
  }

  @Get('carry-over')
  proposal(@Query(seasonQuery) q: { seasonId: number }) {
    return this.service.proposal(q.seasonId);
  }

  @Get('reminders')
  reminders(@Query(seasonQuery) q: { seasonId: number }) {
    return this.service.reminders(q.seasonId);
  }

  @Post()
  @HttpCode(201)
  create(@Body(new JoiValidationPipe(createExpenseSchema)) body: CreateExpenseInput) {
    return this.service.create(body);
  }

  @Patch(':id')
  update(@Param(idParam) p: { id: number }, @Body(new JoiValidationPipe(updateExpenseSchema)) body: UpdateExpenseInput) {
    return this.service.update(p.id, body);
  }

  @Patch('goods/:id')
  updateGoods(@Param(idParam) p: { id: number }, @Body(new JoiValidationPipe(updateGoodsCostSchema)) body: UpdateGoodsCostInput) {
    return this.service.updateGoodsCost(p.id, body);
  }

  @Patch('goods/:id/notes')
  @HttpCode(204)
  setGoodsNotes(@Param(idParam) p: { id: number }, @Body(new JoiValidationPipe(updateNotesSchema)) body: UpdateNotesInput) {
    return this.service.setGoodsNotes(p.id, normalizeNotes(body.notes));
  }

  @Get(':id/delete-preview')
  deletePreview(@Param(idParam) p: { id: number }) {
    return this.service.deletePreview(p.id);
  }

  @Patch(':id/notes')
  @HttpCode(204)
  setNotes(@Param(idParam) p: { id: number }, @Body(new JoiValidationPipe(updateNotesSchema)) body: UpdateNotesInput) {
    return this.service.setNotes(p.id, normalizeNotes(body.notes));
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param(idParam) p: { id: number }) {
    return this.service.remove(p.id);
  }

  @Post('carry-over')
  @HttpCode(201)
  approve(@Body(new JoiValidationPipe(approveCarryOverSchema)) body: ApproveCarryOverInput) {
    return this.service.approveCarryOver(body);
  }
}

