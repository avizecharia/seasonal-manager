import { BadRequestException, Injectable } from '@nestjs/common';
import { CreateSupplierInput, Supplier, SupplierSettlement } from '@seasonal-manager/shared-types';
import { SupplierDal } from '../Dal/Supplier.dal';
import { toSupplierSettlement } from '../Helpers/Supplier.helpers';

@Injectable()
export class SupplierService {
  constructor(private readonly dal: SupplierDal) {}

  list(): Promise<Supplier[]> {
    return this.dal.findAll() as Promise<Supplier[]>;
  }

  async create(input: CreateSupplierInput): Promise<Supplier> {
    if (await this.dal.findByName(input.name)) throw new BadRequestException('ספק בשם זה כבר קיים');
    return this.dal.create(input) as Promise<Supplier>;
  }

  async settlements(): Promise<SupplierSettlement[]> {
    const [suppliers, consignment, payments, regular] = await Promise.all([
      this.dal.findAll(),
      this.dal.consignmentTotals(),
      this.dal.paymentsTotals(),
      this.dal.regularPurchaseTotals(),
    ]);
    return suppliers.map((supplier) => toSupplierSettlement(supplier, consignment, payments, regular));
  }
}
