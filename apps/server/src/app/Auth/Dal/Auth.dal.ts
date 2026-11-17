import { HttpException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { UserEntity } from '../../entities/entities';
import { AUTH_WRITE_LOCK_ID } from '../Helpers/Auth.helpers';

@Injectable()
export class AuthDal {
  constructor(@InjectRepository(UserEntity) private readonly users: Repository<UserEntity>) {}

  get dataSource(): DataSource {
    return this.users.manager.connection;
  }

  /**
   * Every local auth write (signup/login here, cutover scripts externally) runs inside this
   * advisory transaction lock. The freeze/mode check happens after the lock is taken, so a
   * cutover freeze first waits for in-flight writers to commit, then atomically turns later
   * writers away - no quiescence guessing. If the control table is unreadable we allow:
   * pre-cutover that is today's behavior, and during cutover the freeze is verified by
   * reading it back inside the same lock.
   */
  async withAuthWriteLock<T>(work: (users: Repository<UserEntity>) => Promise<T>): Promise<T> {
    return this.users.manager.transaction(async (m) => {
      await m.query('SELECT pg_advisory_xact_lock($1)', [AUTH_WRITE_LOCK_ID]);
      try {
        const rows = (await m.query(`SELECT "key", "value" FROM "auth_control" WHERE "key" IN ('freeze', 'mode')`)) as { key: string; value: string }[];
        const flags = Object.fromEntries(rows.map((r) => [r.key, r.value]));
        if (flags['freeze'] === 'true' || flags['mode'] === 'remote') {
          throw new HttpException('תחזוקה זמנית, נסו שוב בעוד דקה', 503);
        }
      } catch (e) {
        if (e instanceof HttpException) throw e;
      }
      return work(m.getRepository(UserEntity));
    });
  }

  findByEmail(email: string) {
    return this.users.findOneBy({ email });
  }

  findById(id: number) {
    return this.users.findOneBy({ id });
  }
}
