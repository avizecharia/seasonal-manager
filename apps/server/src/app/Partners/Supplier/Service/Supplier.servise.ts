import { ensureOwned } from '../../../Shared/Helpers/Ownership.helpers';
import { BadRequestException, Injectable } from '@nestjs/common';
import { CreateSupplierInput, DeletePreview, DeleteResult, Supplier, SupplierSettlement, UpdateSupplierInput } from '@seasonal-manager/shared-types';
import { SupplierDal } from '../Dal/Supplier.dal';
import { toSupplier, toSupplierSettlement } from '../Helpers/Supplier.helpers';

@Injectable()
export class SupplierService {
  constructor(private readonly dal: SupplierDal) {}

  async list(includeArchived = false): Promise<Supplier[]> {
    return (await this.dal.findAll(includeArchived)).map(toSupplier);
  }

  async update(id: number, input: UpdateSupplierInput): Promise<Supplier> {
    const supplier = ensureOwned(await this.dal.findById(id), 'הספק לא נמצא');
    if (supplier.archivedAt) throw new BadRequestException('הספק בארכיון - שחזרו אותו מהארכיון כדי לערוך');
    if (input.name !== undefined) {
      const existing = await this.dal.findByName(input.name);
      if (existing && existing.id !== id) throw new BadRequestException('ספק בשם זה כבר קיים');
    }
    const record: Record<string, unknown> = {};
    for (const key of ['name', 'phone', 'email'] as const) if (input[key] !== undefined) record[key] = input[key];
    await this.dal.update(id, record);
    return toSupplier((await this.dal.findById(id))!);
  }

  async setNotes(id: number, notes: string | null): Promise<void> {
    ensureOwned(await this.dal.findById(id), 'הספק לא נמצא');
    await this.dal.update(id, { notes });
  }

  async deletePreview(id: number): Promise<DeletePreview> {
    ensureOwned(await this.dal.findById(id), 'הספק לא נמצא');
    return this.dal.deletePreview(id);
  }

  async remove(id: number): Promise<DeleteResult> {
    const result = await this.dal.deleteOrArchive(id);
    return ensureOwned(result, 'הספק לא נמצא');
  }

  async restore(id: number): Promise<void> {
    ensureOwned(await this.dal.findById(id), 'הספק לא נמצא');
    await this.dal.restore(id);
  }

  async create(input: CreateSupplierInput): Promise<Supplier> {
    if (await this.dal.findByName(input.name)) throw new BadRequestException('ספק בשם זה כבר קיים');
    return toSupplier(await this.dal.create(input));
  }

  async settlements(includeArchived = false): Promise<SupplierSettlement[]> {
    const [suppliers, consignment, payments, regular] = await Promise.all([
      this.dal.findAll(includeArchived),
      this.dal.consignmentTotals(),
      this.dal.paymentsTotals(),
      this.dal.regularPurchaseTotals(),
    ]);
    return suppliers.map((supplier) => toSupplierSettlement(supplier, consignment, payments, regular));
  }
}
