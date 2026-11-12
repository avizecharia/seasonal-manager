import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { CreatePurchaseInput, GoodsType, PurchaseRecord, PurchaseStatus } from '@seasonal-manager/shared-types';
import { PurchaseDal } from '../Dal/Purchase.dal';
import { toPurchaseRecord } from '../Helpers/Purchase.helpers';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SeasonEntity, SupplierEntity } from '../../entities/entities';
import { currentUserId } from '../../Shared/Tenant/Tenant.helpers';

@Injectable()
export class PurchaseService {
  constructor(
    private readonly dal: PurchaseDal,
    @InjectRepository(SeasonEntity) private readonly seasons: Repository<SeasonEntity>,
    @InjectRepository(SupplierEntity) private readonly suppliers: Repository<SupplierEntity>,
  ) {}

  async list(seasonId: number): Promise<PurchaseRecord[]> {
    const [purchases, counts] = await Promise.all([this.dal.findBySeason(seasonId), this.dal.receiptCounts(seasonId)]);
    return purchases.map((p) => toPurchaseRecord(p, counts.get(p.id) ?? 0));
  }

  async create(input: CreatePurchaseInput): Promise<PurchaseRecord> {
    if (!(await this.seasons.exists({ where: { id: input.seasonId, userId: currentUserId() } }))) throw new NotFoundException('העונה לא נמצאה');
    if (!(await this.suppliers.exists({ where: { id: input.supplierId, userId: currentUserId() } }))) throw new NotFoundException('הספק לא נמצא');
    const saved = await this.dal.create({
      seasonId: input.seasonId,
      supplierId: input.supplierId,
      type: input.type,
      consignmentPercent: input.type === GoodsType.Consignment ? input.consignmentPercent : null,
      unitCost: input.type === GoodsType.Regular ? input.unitCost ?? null : null,
      status: PurchaseStatus.Draft,
    });
    const full = await this.dal.findById(saved.id);
    return toPurchaseRecord(full!, 0);
  }

  async activate(id: number): Promise<void> {
    const purchase = await this.dal.findById(id);
    if (!purchase) throw new NotFoundException('הרכישה לא נמצאה');
    if (purchase.status !== PurchaseStatus.Draft) throw new BadRequestException('אפשר להפעיל רק רכישה בסטטוס טיוטה');
    purchase.status = PurchaseStatus.Active;
    purchase.activatedAt = new Date();
    await this.dal.save(purchase);
  }

  async fulfill(id: number): Promise<void> {
    const purchase = await this.dal.findById(id);
    if (!purchase) throw new NotFoundException('הרכישה לא נמצאה');
    if (purchase.status !== PurchaseStatus.Active) throw new BadRequestException('אפשר לסמן כהושלמה רק רכישה פעילה');
    purchase.status = PurchaseStatus.Fulfilled;
    purchase.fulfilledAt = new Date();
    await this.dal.save(purchase);
  }
}
