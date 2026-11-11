import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { GoodsReceiptService } from './goods-receipt.service';

@Controller('goods-receipts')
export class GoodsReceiptController {
  constructor(private readonly service: GoodsReceiptService) {}

  /** גוף הבקשה לא מטופס: הוולידציה המשותפת בודקת כל שדה. */
  @Post()
  @HttpCode(201)
  create(@Body() body: unknown) {
    return this.service.create(body);
  }
}
