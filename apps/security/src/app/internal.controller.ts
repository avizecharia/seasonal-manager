import { Body, Controller, Headers, HttpCode, HttpException, NotFoundException, Post, UnauthorizedException } from '@nestjs/common';
import { safeEqual } from './auth.helpers';
import { SecurityService } from './security.service';

/** Service-to-service endpoints. Every call requires the shared internal key; without it the endpoint answers 401 like any unknown caller. */
@Controller('internal')
export class InternalController {
  constructor(private readonly service: SecurityService) {}

  private assertInternal(key: string | undefined): void {
    if (!safeEqual(key, process.env['INTERNAL_KEY'])) throw new UnauthorizedException();
  }

  @Post('introspect')
  @HttpCode(200)
  async introspect(@Headers('x-internal-key') key: string | undefined, @Body() body: { token?: string }) {
    this.assertInternal(key);
    const user = await this.service.validateToken(typeof body?.token === 'string' ? body.token : undefined);
    if (!user) throw new UnauthorizedException();
    return { userId: user.id, email: user.email, role: user.role, mustChangePassword: user.mustChangePassword };
  }

  @Post('exchange')
  @HttpCode(200)
  async exchange(@Headers('x-internal-key') key: string | undefined, @Body() body: { userId?: number; legacyTokenHash?: string; legacyIat?: number }) {
    this.assertInternal(key);
    if (!Number.isInteger(body?.userId) || typeof body?.legacyTokenHash !== 'string' || !/^[0-9a-f]{64}$/.test(body.legacyTokenHash)) {
      throw new NotFoundException();
    }
    const legacyIat = Number.isInteger(body?.legacyIat) && (body.legacyIat as number) > 0 ? (body.legacyIat as number) : null;
    const issued = await this.service.exchange(body.userId!, body.legacyTokenHash, legacyIat);
    if (issued === 'unknown-user') throw new NotFoundException();
    if (issued === 'closed' || issued === 'replayed') throw new UnauthorizedException();
    if ('reused' in issued) return { reused: true, user: issued.reused };
    return issued;
  }

  /**
   * Delivery drain for the recovery outbox. Wire a scheduled invocation (e.g. a scheduled
   * function hitting this endpoint every minute) at deploy time; it is internal-key only and
   * bounded per call, so its own provider waits never touch the anonymous request path.
   */
  /** Owner status of the mail provider (durable, no user data). Read by the app server for admins only. */
  @Post('mailer-status')
  @HttpCode(200)
  async mailerStatus(@Headers('x-internal-key') key: string | undefined) {
    this.assertInternal(key);
    return this.service.mailerStatus();
  }

  @Post('drain-resets')
  @HttpCode(200)
  async drainResets(@Headers('x-internal-key') key: string | undefined) {
    this.assertInternal(key);
    // Internal-key only: the mailer health (e.g. token_dead) is the owner-visible alert for the scheduler.
    const result = await this.service.drainResetDeliveries();
    const health = this.service.mailerHealth();
    // Cold instances have no process memory: the durable record decides whether the scheduled run must fail loudly.
    const durable = await this.service.mailerStatus();
    const body = health ? { ...result, mailer: health } : result; // contract unchanged for mailers without health
    // A dead credential must fail the scheduled job loudly (non-2xx shows in the scheduler's logs).
    // Internal-key endpoint only: the anonymous recovery answers are untouched and stay uniform.
    if (health?.state === 'token_dead' || durable.state === 'token_dead') throw new HttpException({ ...body, status: durable }, 503);
    return body;
  }
}

