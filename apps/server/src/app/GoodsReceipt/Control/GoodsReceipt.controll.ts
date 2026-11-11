import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { CreateGoodsReceiptInput, goodsReceiptSchema } from '@seasonal-manager/shared-types';
import { JoiValidationPipe } from '../../Shared/Helpers/JoiValidation.pipe';
import { seasonQuery } from '../../Shared/Helpers/SeasonQuery.helpers';
import { GOODS_RECEIPT_ROUTE } from '../Route/GoodsReceipt.route';
import { GoodsReceiptService } from '../Service/GoodsReceipt.servise';

@Controller(GOODS_RECEIPT_ROUTE)
export class GoodsReceiptController {
  constructor(private readonly service: GoodsReceiptService) {}

  @Get()
  list(@Query(seasonQuery) q: { seasonId: number }) {
    return this.service.list(q.seasonId);
  }

  @Post()
  @HttpCode(201)
  create(@Body(new JoiValidationPipe(goodsReceiptSchema)) body: CreateGoodsReceiptInput) {
    return this.service.create(body);
  }
}
