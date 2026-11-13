import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { CreateSupplierInput, UpdateNotesInput, UpdateSupplierInput, createSupplierSchema, updateNotesSchema, updateSupplierSchema } from '@seasonal-manager/shared-types';
import { JoiValidationPipe } from '../../../Shared/Helpers/JoiValidation.pipe';
import { normalizeNotes } from '../../../Shared/Helpers/Notes.helpers';
import { idParam } from '../../../Shared/Helpers/SeasonQuery.helpers';
import { SUPPLIER_ROUTE } from '../Route/Supplier.route';
import { SupplierService } from '../Service/Supplier.servise';

@Controller(SUPPLIER_ROUTE)
export class SupplierController {
  constructor(private readonly service: SupplierService) {}

  @Get()
  list(@Query('includeArchived') includeArchived?: string) {
    return this.service.list(includeArchived === 'true');
  }

  @Post()
  @HttpCode(201)
  create(@Body(new JoiValidationPipe(createSupplierSchema)) body: CreateSupplierInput) {
    return this.service.create(body);
  }

  @Get('settlements')
  settlements(@Query('includeArchived') includeArchived?: string) {
    return this.service.settlements(includeArchived === 'true');
  }

  @Get(':id/delete-preview')
  deletePreview(@Param(idParam) p: { id: number }) {
    return this.service.deletePreview(p.id);
  }

  @Patch(':id')
  update(@Param(idParam) p: { id: number }, @Body(new JoiValidationPipe(updateSupplierSchema)) body: UpdateSupplierInput) {
    return this.service.update(p.id, body);
  }

  @Patch(':id/notes')
  @HttpCode(204)
  setNotes(@Param(idParam) p: { id: number }, @Body(new JoiValidationPipe(updateNotesSchema)) body: UpdateNotesInput) {
    return this.service.setNotes(p.id, normalizeNotes(body.notes));
  }

  @Patch(':id/restore')
  @HttpCode(204)
  restore(@Param(idParam) p: { id: number }) {
    return this.service.restore(p.id);
  }

  @Delete(':id')
  remove(@Param(idParam) p: { id: number }) {
    return this.service.remove(p.id);
  }
}

