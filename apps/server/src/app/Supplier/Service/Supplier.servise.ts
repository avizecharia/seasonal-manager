import { Injectable } from '@nestjs/common';
import { Supplier } from '@seasonal-manager/shared-types';
import { SupplierDal } from '../Dal/Supplier.dal';

@Injectable()
export class SupplierService {
  constructor(private readonly dal: SupplierDal) {}

  list(): Promise<Supplier[]> {
    return this.dal.findAll() as Promise<Supplier[]>;
  }
}
