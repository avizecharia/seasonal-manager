import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { buildDataSourceOptions } from './database/data-source';
import { SeedService } from './database/seed.service';
import { ALL_ENTITIES } from './entities/entities';
import { GoodsReceiptController } from './controllers/goods-receipt.controller';
import { InventoryController } from './controllers/inventory.controller';
import { BoxDal } from './dal/box.dal';
import { CatalogDal } from './dal/catalog.dal';
import { GoodsReceiptDal } from './dal/goods-receipt.dal';
import { GoodsReceiptService } from './services/goods-receipt.service';
import { InventoryService } from './services/inventory.service';

@Module({
  imports: [TypeOrmModule.forRoot(buildDataSourceOptions()), TypeOrmModule.forFeature(ALL_ENTITIES)],
  controllers: [InventoryController, GoodsReceiptController],
  providers: [InventoryService, GoodsReceiptService, CatalogDal, BoxDal, GoodsReceiptDal, SeedService],
})
export class AppModule {}
