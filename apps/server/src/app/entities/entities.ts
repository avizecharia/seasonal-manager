import { Column, Entity, Index, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn, ValueTransformer } from 'typeorm';
import { ASSISTANT_ENTITIES } from '../Assistant/Assistant.entities';
import { BoxClosure, Grade, GoodsType, Moisture, CustomerType, PaymentDirection, PaymentMethod, PurchaseStatus, PurchaseLineStatus, SaleMode, SaleRow, Species } from '@seasonal-manager/shared-types';

const num: ValueTransformer = {
  to: (v?: number | null) => v,
  from: (v?: string | null) => (v === null || v === undefined ? v : Number(v)),
};

@Entity('app_user')
export class UserEntity {
  @PrimaryGeneratedColumn() id!: number;
  @Column({ unique: true }) email!: string;
  @Column() passwordHash!: string;
  @Column({ default: 0 }) failedAttempts!: number;
  @Column({ type: 'timestamp', nullable: true }) lockedUntil?: Date | null;
  @Column({ type: 'timestamp', default: () => 'now()' }) createdAt!: Date;
}

@Entity('product_category')
export class ProductCategoryEntity {
  @PrimaryGeneratedColumn() id!: number;
  @Index() @Column() userId!: number;
  @Column() name!: string;
}

@Entity('season')
export class SeasonEntity {
  @PrimaryGeneratedColumn() id!: number;
  @Index() @Column() userId!: number;
  @Column() categoryId!: number;
  @ManyToOne(() => ProductCategoryEntity) @JoinColumn({ name: 'categoryId' }) category!: ProductCategoryEntity;
  @Column() year!: number;
  @Column() name!: string;
  @Column({ type: 'date' }) startDate!: string;
  @Column({ type: 'date' }) endDate!: string;
  @Column({ default: false }) active!: boolean;
}

@Entity('supplier')
export class SupplierEntity {
  @PrimaryGeneratedColumn() id!: number;
  @Index() @Column() userId!: number;
  @Column() name!: string;
  @Column({ type: 'varchar', nullable: true }) phone?: string | null;
  @Column({ type: 'varchar', nullable: true }) email?: string | null;
  @Column({ type: 'text', nullable: true }) notes?: string | null;
  @Column({ type: 'timestamptz', nullable: true }) archivedAt?: Date | null;
}

@Entity('product')
export class ProductEntity {
  @PrimaryGeneratedColumn() id!: number;
  @Index() @Column() userId!: number;
  @Column() categoryId!: number;
  @ManyToOne(() => ProductCategoryEntity) @JoinColumn({ name: 'categoryId' }) category!: ProductCategoryEntity;
  @Column() supplierId!: number;
  @ManyToOne(() => SupplierEntity) @JoinColumn({ name: 'supplierId' }) supplier!: SupplierEntity;
  @Column() name!: string;
  @Column({ type: 'varchar', nullable: true }) species?: string | null;
  @Column({ type: 'varchar', nullable: true }) grade?: string | null;
  @Column({ type: 'varchar', default: Moisture.Wet }) moisture!: Moisture;
  @Column({ type: 'boolean', default: true }) carryOver!: boolean;
  @Column({ type: 'numeric', precision: 10, scale: 2, transformer: num }) basePrice!: number;
  @Column({ type: 'numeric', precision: 10, scale: 2, nullable: true, transformer: num }) purchaseCost?: number | null;
  @Column({ type: 'text', nullable: true }) notes?: string | null;
  @Column({ type: 'timestamptz', nullable: true }) archivedAt?: Date | null;
}

@Entity('purchase')
export class PurchaseEntity {
  @Column({ default: 0 }) revision!: number;
  @PrimaryGeneratedColumn() id!: number;
  @Index() @Column() userId!: number;
  @Column() seasonId!: number;
  @ManyToOne(() => SeasonEntity) @JoinColumn({ name: 'seasonId' }) season!: SeasonEntity;
  @Column() supplierId!: number;
  @ManyToOne(() => SupplierEntity) @JoinColumn({ name: 'supplierId' }) supplier!: SupplierEntity;
  @Column({ type: 'varchar' }) type!: GoodsType;
  @Column({ type: 'numeric', precision: 5, scale: 2, nullable: true, transformer: num }) consignmentPercent?: number | null;
  @Column({ type: 'varchar', default: PurchaseStatus.Draft }) status!: PurchaseStatus;
  @Column({ type: 'timestamptz', default: () => 'now()' }) createdAt!: Date;
  @Column({ type: 'timestamptz', nullable: true }) activatedAt?: Date | null;
  @Column({ type: 'timestamptz', nullable: true }) fulfilledAt?: Date | null;
  @Column({ type: 'text', nullable: true }) notes?: string | null;
  @OneToMany(() => PurchaseLineEntity, (line) => line.purchase) lines?: PurchaseLineEntity[];
}

@Entity('purchase_line')
export class PurchaseLineEntity {
  @PrimaryGeneratedColumn() id!: number;
  @Index() @Column() userId!: number;
  @Column() purchaseId!: number;
  @ManyToOne(() => PurchaseEntity, (p) => p.lines, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'purchaseId' }) purchase!: PurchaseEntity;
  @Column() productId!: number;
  @ManyToOne(() => ProductEntity) @JoinColumn({ name: 'productId' }) product!: ProductEntity;
  @Column() boxCount!: number;
  @Column() itemsPerBox!: number;
  @Column({ type: 'numeric', precision: 10, scale: 2, nullable: true, transformer: num }) unitCost?: number | null;
  @Column({ default: 0 }) arrivedBoxCount!: number;
  @Column({ type: 'varchar', default: PurchaseLineStatus.Pending }) status!: PurchaseLineStatus;
  @Column({ type: 'date', nullable: true }) arrivedAt?: string | null;
  /** Set only when the user explicitly marked the not-yet-arrived remainder as "won't arrive". NULL on older rows: whether the rest was cancelled was never recorded. */
  @Column({ type: 'date', nullable: true }) remainderClosedAt?: string | null;
}

@Entity('goods_receipt')
export class GoodsReceiptEntity {
  @PrimaryGeneratedColumn() id!: number;
  @Index() @Column() userId!: number;
  @Column() seasonId!: number;
  @ManyToOne(() => SeasonEntity) @JoinColumn({ name: 'seasonId' }) season!: SeasonEntity;
  @Column() supplierId!: number;
  @ManyToOne(() => SupplierEntity) @JoinColumn({ name: 'supplierId' }) supplier!: SupplierEntity;
  @Column({ type: 'varchar' }) type!: GoodsType;
  @Column({ type: 'numeric', precision: 5, scale: 2, nullable: true, transformer: num }) consignmentPercent?: number | null;
  @Column({ type: 'numeric', precision: 10, scale: 2, nullable: true, transformer: num }) unitCost?: number | null;
  @Column({ type: 'date' }) receivedAt!: string;
  @Column({ type: 'text', nullable: true }) notes?: string | null;
  @Column({ nullable: true }) purchaseId?: number | null;
  @ManyToOne(() => PurchaseEntity) @JoinColumn({ name: 'purchaseId' }) purchase?: PurchaseEntity | null;
}

@Entity('box')
export class BoxEntity {
  @PrimaryGeneratedColumn() id!: number;
  @Index() @Column() userId!: number;
  @Column() seasonId!: number;
  @ManyToOne(() => SeasonEntity) @JoinColumn({ name: 'seasonId' }) season!: SeasonEntity;
  @Column() productId!: number;
  @ManyToOne(() => ProductEntity) @JoinColumn({ name: 'productId' }) product!: ProductEntity;
  @Column() goodsReceiptId!: number;
  @ManyToOne(() => GoodsReceiptEntity) @JoinColumn({ name: 'goodsReceiptId' }) goodsReceipt!: GoodsReceiptEntity;
  @Column() itemCount!: number;
  @Column({ type: 'varchar', nullable: true }) closedAs?: BoxClosure | null;
}

@Entity('customer')
export class CustomerEntity {
  @PrimaryGeneratedColumn() id!: number;
  @Index() @Column() userId!: number;
  @Column() name!: string;
  @Column({ type: 'varchar', nullable: true }) type?: CustomerType | null;
  @Column({ type: 'varchar', nullable: true }) phone?: string | null;
  @Column({ type: 'varchar', nullable: true }) email?: string | null;
  @Column({ type: 'text', nullable: true }) notes?: string | null;
  @Column({ type: 'timestamptz', nullable: true }) archivedAt?: Date | null;
}

@Entity('sale')
export class SaleEntity {
  @Index() @Column({ type: 'uuid', default: () => 'gen_random_uuid()' }) transactionId!: string;
  @Column({ default: 0 }) revision!: number;
  @PrimaryGeneratedColumn() id!: number;
  @Index() @Column() userId!: number;
  @Column() seasonId!: number;
  @ManyToOne(() => SeasonEntity) @JoinColumn({ name: 'seasonId' }) season!: SeasonEntity;
  @Column() customerId!: number;
  @ManyToOne(() => CustomerEntity) @JoinColumn({ name: 'customerId' }) customer!: CustomerEntity;
  @Column() boxId!: number;
  @ManyToOne(() => BoxEntity) @JoinColumn({ name: 'boxId' }) box!: BoxEntity;
  @Column({ type: 'varchar' }) mode!: SaleMode;
  @Column({ type: 'varchar', default: 'active' }) status!: string;
  @Column() quantity!: number;
  @Column({ type: 'numeric', precision: 10, scale: 2, nullable: true, transformer: num }) overridePrice?: number | null;
  @Column({ default: false }) pickedUp!: boolean;
  @Column({ type: 'timestamp' }) createdAt!: Date;
  @Column({ type: 'text', nullable: true }) notes?: string | null;
}

/** Immutable cancellation snapshot. No box FK: purchase arrival can later be undone without losing history. */
@Entity('cancelled_order')
export class CancelledOrderEntity {
  @PrimaryGeneratedColumn() id!: number;
  @Index() @Column() userId!: number;
  @Column({ type: 'uuid' }) transactionId!: string;
  @Column() seasonId!: number;
  @Column() customerId!: number;
  @Column({ type: 'timestamptz' }) cancelledAt!: Date;
  @Column({ type: 'jsonb' }) rows!: SaleRow[];
  @Column({ type: 'jsonb' }) originalRecords!: Record<string, unknown>[];
}

@Entity('payment')
export class PaymentEntity {
  @Index() @Column({ type: 'int', nullable: true }) seasonId!: number | null;
  @ManyToOne(() => SeasonEntity, { nullable: true }) @JoinColumn({ name: 'seasonId' }) season?: SeasonEntity | null;
  @PrimaryGeneratedColumn() id!: number;
  @Index() @Column() userId!: number;
  @Column({ type: 'varchar' }) direction!: PaymentDirection;
  @Column({ type: 'varchar', default: PaymentMethod.Cash }) method!: PaymentMethod;
  @Column({ type: 'int', nullable: true }) customerId?: number | null;
  @ManyToOne(() => CustomerEntity, { nullable: true }) @JoinColumn({ name: 'customerId' }) customer?: CustomerEntity | null;
  @Column({ type: 'int', nullable: true }) supplierId?: number | null;
  @ManyToOne(() => SupplierEntity, { nullable: true }) @JoinColumn({ name: 'supplierId' }) supplier?: SupplierEntity | null;
  @Column({ type: 'numeric', precision: 10, scale: 2, transformer: num }) amount!: number;
  @Column({ type: 'date' }) paidAt!: string;
  @Column({ type: 'date', nullable: true }) dueDate?: string | null;
  @Column({ type: 'date', nullable: true }) redeemedAt?: string | null;
  @Column({ type: 'text', nullable: true }) notes?: string | null;
}

@Entity('expense')
export class ExpenseEntity {
  @PrimaryGeneratedColumn() id!: number;
  @Index() @Column() userId!: number;
  @Column() seasonId!: number;
  @ManyToOne(() => SeasonEntity) @JoinColumn({ name: 'seasonId' }) season!: SeasonEntity;
  @Column() description!: string;
  @Column({ type: 'numeric', precision: 10, scale: 2, transformer: num }) amount!: number;
  @Column({ type: 'date' }) spentAt!: string;
  @Column({ type: 'int', nullable: true }) carriedFromId?: number | null;
  @Column({ type: 'text', nullable: true }) notes?: string | null;
}

export const ALL_ENTITIES = [
  UserEntity,
  ProductCategoryEntity, SeasonEntity, SupplierEntity, ProductEntity, PurchaseEntity, PurchaseLineEntity, GoodsReceiptEntity,
  BoxEntity, CustomerEntity, SaleEntity, CancelledOrderEntity, PaymentEntity, ExpenseEntity,
  ...ASSISTANT_ENTITIES,
];
