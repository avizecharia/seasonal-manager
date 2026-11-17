import { Body, Controller, Get, Headers, HttpCode, HttpException, Post, Req, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { Credentials, credentialsSchema } from '@seasonal-manager/shared-types';
import { JoiValidationPipe } from './validation.pipe';
import { createIpLimiter } from './auth.helpers';
import { SecurityService } from './security.service';

const signupLimit = createIpLimiter(10, 60 * 60_000);
const loginLimit = createIpLimiter(30, 15 * 60_000);
const clientKey = (req: Request) => String(req.headers['x-forwarded-for'] ?? req.ip).split(',')[0].trim();

/** Public auth surface. Server-to-server only: the app proxies here; browsers never call this service directly (no CORS, no cookies). */
@Controller('auth')
export class SecurityAuthController {
  constructor(private readonly service: SecurityService) {}

  @Post('signup')
  @HttpCode(201)
  signup(@Body(new JoiValidationPipe(credentialsSchema)) body: Credentials, @Req() req: Request) {
    if (!signupLimit(clientKey(req))) throw new HttpException('יותר מדי הרשמות. נסו שוב מאוחר יותר', 429);
    return this.service.signup(body);
  }

  @Post('login')
  @HttpCode(200)
  login(@Body(new JoiValidationPipe(credentialsSchema)) body: Credentials, @Req() req: Request) {
    if (!loginLimit(clientKey(req))) throw new HttpException('יותר מדי ניסיונות. נסו שוב בעוד כמה דקות', 429);
    return this.service.login(body);
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@Headers('x-session-token') token?: string) {
    await this.service.logout(token);
  }

  @Get('me')
  async me(@Headers('x-session-token') token?: string) {
    const user = await this.service.validateToken(token);
    if (!user) throw new UnauthorizedException('נדרשת התחברות');
    return { id: user.id, email: user.email };
  }
}
