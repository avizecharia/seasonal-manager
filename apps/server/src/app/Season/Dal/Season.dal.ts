import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SeasonEntity } from '../../entities/entities';

@Injectable()
export class SeasonDal {
  constructor(@InjectRepository(SeasonEntity) private readonly seasons: Repository<SeasonEntity>) {}

  findAll() {
    return this.seasons.find({ order: { id: 'ASC' } });
  }

  findById(id: number) {
    return this.seasons.findOne({ where: { id } });
  }
}
