import { Injectable, Logger } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { currentUserId, runAsUser } from '../Shared/Tenant/Tenant.helpers';
import { GoodsType, Grade, Species } from '@seasonal-manager/shared-types';
import {
  BoxEntity, GoodsReceiptEntity, ProductCategoryEntity, ProductEntity, SeasonEntity, SupplierEntity,
} from '../entities/entities';

const dayAnchor = (isoDay: string) => Date.parse(`${isoDay}T00:00:00Z`);

@Injectable()
export class SeedService {
  private readonly log = new Logger(SeedService.name);
  constructor(private readonly ds: DataSource) {}

  async seed(userId: number): Promise<boolean> {
    return this.ds.transaction((m) => runAsUser(userId, () => this.seedUser(m)));
  }

  private async seedUser(m: EntityManager): Promise<boolean> {
    {
      if ((await m.count(SeasonEntity, { where: { userId: currentUserId() } })) > 0) return false;
      const [arba, matzot] = await m.save(ProductCategoryEntity, [{ name: 'ארבעת המינים' }, { name: 'מצות' }]);
      const [s1, s2] = await m.save(SeasonEntity, [
        { categoryId: arba.id, year: 2026, name: 'ארבעת המינים 2026', startDate: dayAnchor('2026-09-01'), endDate: dayAnchor('2026-10-10'), active: true },
        { categoryId: matzot.id, year: 2026, name: 'מצות 2026', startDate: dayAnchor('2026-02-15'), endDate: dayAnchor('2026-04-05'), active: true },
      ]);
      const [sup1, sup2, sup3, sup4] = await m.save(SupplierEntity, [
        { name: 'משה כהן - מושב' }, { name: 'מטעי הגליל' }, { name: 'יבוא מקורפו' }, { name: 'מאפיית המצות' },
      ]);
      const p = await m.save(ProductEntity, [
        { categoryId: arba.id, supplierId: sup1.id, name: 'אתרוג', species: Species.Etrog, grade: Grade.Mehudar, basePrice: 120 },
        { categoryId: arba.id, supplierId: sup1.id, name: 'אתרוג', species: Species.Etrog, grade: Grade.A, basePrice: 70 },
        { categoryId: arba.id, supplierId: sup2.id, name: 'לולב', species: Species.Lulav, grade: Grade.Mehudar, basePrice: 45 },
        { categoryId: arba.id, supplierId: sup2.id, name: 'הדס', species: Species.Hadas, grade: Grade.A, basePrice: 15 },
        { categoryId: arba.id, supplierId: sup3.id, name: 'ערבה', species: Species.Aravah, grade: Grade.Regular, basePrice: 8 },
        { categoryId: matzot.id, supplierId: sup4.id, name: 'מצה שמורה', basePrice: 90 },
        { categoryId: matzot.id, supplierId: sup4.id, name: 'מצה מכונה', basePrice: 18 },
        { categoryId: arba.id, supplierId: sup3.id, name: 'אתרוג', species: Species.Etrog, grade: Grade.Mehudar, basePrice: 120 },
      ]);
      const [r1, r2, r3, r4] = await m.save(GoodsReceiptEntity, [
        { seasonId: s1.id, supplierId: sup1.id, type: GoodsType.Regular, unitCost: 80, receivedAt: dayAnchor('2026-09-10') },
        { seasonId: s1.id, supplierId: sup2.id, type: GoodsType.Consignment, consignmentPercent: 25, receivedAt: dayAnchor('2026-09-12') },
        { seasonId: s1.id, supplierId: sup3.id, type: GoodsType.Consignment, consignmentPercent: 30, receivedAt: dayAnchor('2026-09-14') },
        { seasonId: s2.id, supplierId: sup4.id, type: GoodsType.Regular, unitCost: 12, receivedAt: dayAnchor('2026-02-20') },
      ]);
      const box = (s: SeasonEntity, pr: ProductEntity, r: GoodsReceiptEntity, itemCount: number) => ({
        seasonId: s.id, productId: pr.id, goodsReceiptId: r.id, itemCount,
      });
      await m.save(BoxEntity, [
        box(s1, p[0], r1, 12), box(s1, p[1], r1, 20), box(s1, p[2], r2, 50),
        box(s1, p[3], r2, 100), box(s1, p[4], r3, 200), box(s1, p[7], r3, 10),
        box(s2, p[5], r4, 10), box(s2, p[6], r4, 40),
      ]);
      this.log.log('נתוני דמה נטענו');
      return true;
    }
  }
         }
