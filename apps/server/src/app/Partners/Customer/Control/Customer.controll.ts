import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { CreateCustomerInput, UpdateCustomerInput, UpdateNotesInput, createCustomerSchema, updateCustomerSchema, updateNotesSchema } from '@seasonal-manager/shared-types';
import { idParam, seasonQuery } from '../../../Shared/Helpers/SeasonQuery.helpers';
import { JoiValidationPipe } from '../../../Shared/Helpers/JoiValidation.pipe';
import { normalizeNotes } from '../../../Shared/Helpers/Notes.helpers';
import { CUSTOMER_ROUTE } from '../Route/Customer.route';
import { CustomerService } from '../Service/Customer.servise';

@Controller(CUSTOMER_ROUTE)
export class CustomerController {
  constructor(private readonly service: CustomerService) {}

  @Get()
  list(@Query('includeArchived') includeArchived?: string) {
    return this.service.listWithBalances(includeArchived === 'true');
  }

  @Get(':id/delete-preview')
  deletePreview(@Param(idParam) p: { id: number }) {
    return this.service.deletePreview(p.id);
  }

  @Delete(':id')
  remove(@Param(idParam) p: { id: number }) {
    return this.service.remove(p.id);
  }

  @Patch(':id/restore')
  @HttpCode(204)
  restore(@Param(idParam) p: { id: number }) {
    return this.service.restore(p.id);
  }

  @Patch(':id/notes')
  @HttpCode(204)
  setNotes(@Param(idParam) p: { id: number }, @Body(new JoiValidationPipe(updateNotesSchema)) body: UpdateNotesInput) {
    return this.service.setNotes(p.id, normalizeNotes(body.notes));
  }

  @Get(':id/last-season-report')
  lastSeasonReport(@Param(idParam) p: { id: number }, @Query(seasonQuery) q: { seasonId: number }) {
    return this.service.lastSeasonReport(p.id, q.seasonId);
  }

  @Get(':id/account')
  account(@Param(idParam) p: { id: number }, @Query(seasonQuery) q: { seasonId: number }) {
    return this.service.account(p.id, q.seasonId);
  }

  @Get(':id/purchases')
  purchases(@Param(idParam) p: { id: number }, @Query(seasonQuery) q: { seasonId: number }) {
    return this.service.seasonPurchases(p.id, q.seasonId);
  }

  @Patch(':id')
  update(@Param(idParam) p: { id: number }, @Body(new JoiValidationPipe(updateCustomerSchema)) body: UpdateCustomerInput) {
    return this.service.update(p.id, body);
  }

  @Post()
  @HttpCode(201)
  create(@Body(new JoiValidationPipe(createCustomerSchema)) body: CreateCustomerInput) {
    return this.service.create(body);
  }
}


