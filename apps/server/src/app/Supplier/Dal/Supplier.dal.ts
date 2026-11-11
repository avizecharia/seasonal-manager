import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SupplierEntity } from '../../entities/entities';

@Injectable()
export class SupplierDal {
  constructor(@InjectRepository(SupplierEntity) private readonly suppliers: Repository<SupplierEntity>) {}

  findAll() {
    return this.suppliers.find({ order: { name: 'ASC' }, select: { id: true, name: true, phone: true } });
  }
}
