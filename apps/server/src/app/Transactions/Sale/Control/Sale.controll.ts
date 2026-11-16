import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { UpdateOrderInput, updateOrderSchema, CreateSaleInput, UpdateNotesInput, createSaleSchema, updateNotesSchema } from '@seasonal-manager/shared-types';
import { JoiValidationPipe } from '../../../Shared/Helpers/JoiValidation.pipe';
import { normalizeNotes } from '../../../Shared/Helpers/Notes.helpers';
import { idParam, seasonQuery } from '../../../Shared/Helpers/SeasonQuery.helpers';
import { SALE_ROUTE } from '../Route/Sale.route';
import { SaleService } from '../Service/Sale.servise';

@Controller(SALE_ROUTE)
export class SaleController {
  constructor(private readonly service: SaleService) {}

  @Get(':id/edit')
  editData(@Param(idParam) p: { id: number }) { return this.service.editData(p.id); }

  @Get('groups')
  listGroups(@Query(seasonQuery) q: { seasonId: number }) {
    return this.service.listGroups(q.seasonId);
  }

  @Get()
  list(@Query(seasonQuery) q: { seasonId: number }) {
    return this.service.list(q.seasonId);
  }

  @Post()
  @HttpCode(201)
  create(@Body(new JoiValidationPipe(createSaleSchema)) body: CreateSaleInput) {
    return this.service.create(body);
  }

  @Patch(':id')
  update(@Param(idParam) p: { id: number }, @Body(new JoiValidationPipe(updateOrderSchema)) body: UpdateOrderInput) { return this.service.update(p.id, body); }

  @Patch(':id/notes')
  @HttpCode(204)
  setNotes(@Param(idParam) p: { id: number }, @Body(new JoiValidationPipe(updateNotesSchema)) body: UpdateNotesInput) {
    return this.service.setGroupNotes(p.id, normalizeNotes(body.notes));
  }

  @Patch(':id/group/activate')
  @HttpCode(204)
  activateGroup(@Param(idParam) p: { id: number }) {
    return this.service.activateGroup(p.id);
  }

  @Patch(':id/group/pickup')
  @HttpCode(204)
  markGroupPickedUp(@Param(idParam) p: { id: number }) {
    return this.service.markGroupPickedUp(p.id);
  }

  @Delete(':id/group')
  @HttpCode(204)
  cancelGroup(@Param(idParam) p: { id: number }) {
    return this.service.cancelGroup(p.id);
  }

  @Patch(':id/activate')
  @HttpCode(204)
  activateOrder(@Param(idParam) p: { id: number }) {
    return this.service.activateOrder(p.id);
  }

  @Patch(':id/pickup')
  @HttpCode(204)
  markPickedUp(@Param(idParam) p: { id: number }) {
    return this.service.markPickedUp(p.id);
  }

  @Delete(':id')
  @HttpCode(204)
  cancelOrder(@Param(idParam) p: { id: number }) {
    return this.service.cancelOrder(p.id);
  }
}
