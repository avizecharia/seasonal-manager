import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { buildDataSourceOptions } from './database/data-source';
import { SeedService } from './database/seed.service';
import { ALL_ENTITIES } from './entities/entities';
import { GoodsReceiptController } from './GoodsReceipt/Control/GoodsReceipt.controll';
import { GoodsReceiptDal } from './GoodsReceipt/Dal/GoodsReceipt.dal';
import { GoodsReceiptService } from './GoodsReceipt/Service/GoodsReceipt.servise';
import { InventoryController } from './Inventory/Control/Inventory.controll';
import { InventoryDal } from './Inventory/Dal/Inventory.dal';
import { InventoryService } from './Inventory/Service/Inventory.servise';
import { ProductController } from './Product/Control/Product.controll';
import { ProductDal } from './Product/Dal/Product.dal';
import { ProductService } from './Product/Service/Product.servise';
import { SeasonController } from './Season/Control/Season.controll';
import { SeasonDal } from './Season/Dal/Season.dal';
import { SeasonService } from './Season/Service/Season.servise';
import { SupplierController } from './Supplier/Control/Supplier.controll';
import { SupplierDal } from './Supplier/Dal/Supplier.dal';
import { SupplierService } from './Supplier/Service/Supplier.servise';

@Module({
  imports: [TypeOrmModule.forRoot(buildDataSourceOptions()), TypeOrmModule.forFeature(ALL_ENTITIES)],
  controllers: [SeasonController, SupplierController, ProductController, InventoryController, GoodsReceiptController],
  providers: [
    SeasonService, SeasonDal, SupplierService, SupplierDal, ProductService, ProductDal,
    InventoryService, InventoryDal, GoodsReceiptService, GoodsReceiptDal, SeedService,
  ],
})
export class AppModule {}
