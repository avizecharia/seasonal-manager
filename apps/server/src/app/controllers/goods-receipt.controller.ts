import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { CreateGoodsReceiptInput, goodsReceiptSchema } from '@seasonal-manager/shared-types';
import { JoiValidationPipe } from '../helpers/joi-validation.pipe';
import { ROUTES } from '../routes/routes';
import { GoodsReceiptService } from '../services/goods-receipt.service';

@Controller(ROUTES.goodsReceipts)
export class GoodsReceiptController {
  constructor(private readonly service: GoodsReceiptService) {}

  /** גוף הבקשה מאומת בסכמת Joi (שדות עודפים נזרקים) לפני שמגיע ל-Service. */
  @Post()
  @HttpCode(201)
  create(@Body(new JoiValidationPipe(goodsReceiptSchema)) body: CreateGoodsReceiptInput) {
    return this.service.create(body);
  }
}
