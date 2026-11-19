import { Body, Controller, Headers, HttpCode, NotFoundException, Post, UnauthorizedException } from '@nestjs/common';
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
  async exchange(@Headers('x-internal-key') key: string | undefined, @Body() body: { userId?: number; legacyTokenHash?: string }) {
    this.assertInternal(key);
    if (!Number.isInteger(body?.userId) || typeof body?.legacyTokenHash !== 'string' || !/^[0-9a-f]{64}$/.test(body.legacyTokenHash)) {
      throw new NotFoundException();
    }
    const issued = await this.service.exchange(body.userId!, body.legacyTokenHash);
    if (issued === 'unknown-user') throw new NotFoundException();
    if (issued === 'closed' || issued === 'replayed') throw new UnauthorizedException();
    if ('reused' in issued) return { reused: true, user: issued.reused };
    return issued;
  }
}

