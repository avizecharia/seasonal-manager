import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { buildDataSourceOptions } from './database/data-source';
import { SeedService } from './database/seed.service';
import { ALL_ENTITIES } from './entities/entities';
import { GoodsReceiptController } from './goods-receipt/goods-receipt.controller';
import { GoodsReceiptService } from './goods-receipt/goods-receipt.service';
import { InventoryController } from './inventory/inventory.controller';
import { InventoryService } from './inventory/inventory.service';

@Module({
  imports: [TypeOrmModule.forRoot(buildDataSourceOptions()), TypeOrmModule.forFeature(ALL_ENTITIES)],
  controllers: [InventoryController, GoodsReceiptController],
  providers: [InventoryService, GoodsReceiptService, SeedService],
})
export class AppModule {}
