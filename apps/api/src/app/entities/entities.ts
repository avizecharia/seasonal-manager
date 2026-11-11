import { Column, Entity, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Grade, GoodsType, PaymentDirection, SaleMode, Species } from '@seasonal-manager/shared-types';

@Entity() export class ProductCategoryEntity {
  @PrimaryGeneratedColumn() id!: number;
  @Column() name!: string;
}

@Entity() export class SeasonEntity {
  @PrimaryGeneratedColumn() id!: number;
  @ManyToOne(() => ProductCategoryEntity) category!: ProductCategoryEntity;
  @Column() year!: number;
  @Column() name!: string;
  @Column({ type: 'date' }) startDate!: string;
  @Column({ type: 'date' }) endDate!: string;
  @Column({ default: false }) active!: boolean;
}

@Entity() export class SupplierEntity {
  @PrimaryGeneratedColumn() id!: number;
  @Column() name!: string;
  @Column({ nullable: true }) phone?: string;
}

@Entity() export class ProductEntity {
  @PrimaryGeneratedColumn() id!: number;
  @ManyToOne(() => ProductCategoryEntity) category!: ProductCategoryEntity;
  @Column() name!: string;
  @Column({ type: 'enum', enum: Species, nullable: true }) species?: Species;
  @Column({ type: 'enum', enum: Grade, nullable: true }) grade?: Grade;
  @Column({ type: 'numeric', precision: 10, scale: 2 }) basePrice!: number;
}

@Entity() export class GoodsReceiptEntity {
  @PrimaryGeneratedColumn() id!: number;
  @ManyToOne(() => SeasonEntity) season!: SeasonEntity;
  @ManyToOne(() => SupplierEntity) supplier!: SupplierEntity;
  @Column({ type: 'enum', enum: GoodsType }) type!: GoodsType;
  @Column({ type: 'numeric', precision: 5, scale: 2, nullable: true }) consignmentPercent?: number;
  @Column({ type: 'numeric', precision: 10, scale: 2, nullable: true }) unitCost?: number;
  @Column({ type: 'date' }) receivedAt!: string;
}

@Entity() export class BoxEntity {
  @PrimaryGeneratedColumn() id!: number;
  @ManyToOne(() => SeasonEntity) season!: SeasonEntity;
  @ManyToOne(() => ProductEntity) product!: ProductEntity;
  @ManyToOne(() => GoodsReceiptEntity) goodsReceipt!: GoodsReceiptEntity;
  @Column() itemCount!: number;
}

@Entity() export class CustomerEntity {
  @PrimaryGeneratedColumn() id!: number;
  @Column() name!: string;
  @Column({ nullable: true }) phone?: string;
}

@Entity() export class SaleEntity {
  @PrimaryGeneratedColumn() id!: number;
  @ManyToOne(() => SeasonEntity) season!: SeasonEntity;
  @ManyToOne(() => CustomerEntity) customer!: CustomerEntity;
  @ManyToOne(() => BoxEntity) box!: BoxEntity;
  @Column({ type: 'enum', enum: SaleMode }) mode!: SaleMode;
  @Column() quantity!: number;
  @Column({ type: 'numeric', precision: 10, scale: 2, nullable: true }) overridePrice?: number;
  @Column({ default: false }) pickedUp!: boolean;
  @Column({ type: 'timestamp' }) createdAt!: Date;
}

@Entity() export class PaymentEntity {
  @PrimaryGeneratedColumn() id!: number;
  @Column({ type: 'enum', enum: PaymentDirection }) direction!: PaymentDirection;
  @ManyToOne(() => CustomerEntity, { nullable: true }) customer?: CustomerEntity;
  @ManyToOne(() => SupplierEntity, { nullable: true }) supplier?: SupplierEntity;
  @Column({ type: 'numeric', precision: 10, scale: 2 }) amount!: number;
  @Column({ type: 'date' }) paidAt!: string;
  @Column({ type: 'date', nullable: true }) dueDate?: string;
}

export const ALL_ENTITIES = [
  ProductCategoryEntity, SeasonEntity, SupplierEntity, ProductEntity, GoodsReceiptEntity, BoxEntity,
  CustomerEntity, SaleEntity, PaymentEntity,
];
