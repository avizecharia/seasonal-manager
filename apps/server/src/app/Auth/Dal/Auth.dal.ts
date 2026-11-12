import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UserEntity } from '../../entities/entities';

@Injectable()
export class AuthDal {
  constructor(@InjectRepository(UserEntity) private readonly users: Repository<UserEntity>) {}

  findByEmail(email: string) {
    return this.users.findOneBy({ email });
  }

  findById(id: number) {
    return this.users.findOneBy({ id });
  }

  create(email: string, passwordHash: string) {
    return this.users.save(this.users.create({ email, passwordHash }));
  }

  recordFailure(id: number, failedAttempts: number, lockedUntil: Date | null) {
    return this.users.update({ id }, { failedAttempts, lockedUntil });
  }

  clearFailures(id: number) {
    return this.users.update({ id }, { failedAttempts: 0, lockedUntil: null });
  }
}
