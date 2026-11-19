import { BadRequestException, Body, Controller, ForbiddenException, Get, Headers, HttpCode, HttpException, Post, Req, UnauthorizedException } from '@nestjs/common';
import { normalizeProfileInput, updateProfileSchema } from '@seasonal-manager/shared-types';
import type { Request } from 'express';
import { ChangePasswordInput, Credentials, changePasswordSchema, credentialsSchema } from '@seasonal-manager/shared-types';
import { JoiValidationPipe } from './validation.pipe';
import { createIpLimiter } from './auth.helpers';
import { SecurityService } from './security.service';

const signupLimit = createIpLimiter(10, 60 * 60_000);
const loginLimit = createIpLimiter(30, 15 * 60_000);
const changePasswordLimit = createIpLimiter(20, 15 * 60_000);
const clientKey = (req: Request) => String(req.headers['x-forwarded-for'] ?? req.ip).split(',')[0].trim();

/** Public auth surface. Server-to-server only: the app proxies here; browsers never call this service directly (no CORS, no cookies). */
@Controller('auth')
export class SecurityAuthController {
  constructor(private readonly service: SecurityService) {}

  /**
   * User creation is admin-only: the caller's session token must belong to an admin, so the app
   * forwards it as x-session-token like any authenticated call. The response carries only the new
   * user - no session token - because the admin stays signed in as themselves and the new user
   * signs in with their temporary password, which they are then forced to replace.
   */
  @Post('signup')
  @HttpCode(201)
  async signup(@Body(new JoiValidationPipe(credentialsSchema)) body: Credentials, @Headers('x-session-token') token: string | undefined, @Req() req: Request) {
    if (!signupLimit(clientKey(req))) throw new HttpException('יותר מדי הרשמות. נסו שוב מאוחר יותר', 429);
    const caller = await this.service.validateToken(token);
    if (!caller) throw new UnauthorizedException('נדרשת התחברות');
    if (caller.role !== 'admin') throw new ForbiddenException('רק מנהל יכול ליצור משתמשים');
    return this.service.createUser(body);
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

  @Post('change-password')
  @HttpCode(204)
  async changePassword(@Body(new JoiValidationPipe(changePasswordSchema)) body: ChangePasswordInput, @Headers('x-session-token') token: string | undefined, @Req() req: Request) {
    if (!changePasswordLimit(clientKey(req))) throw new HttpException('יותר מדי ניסיונות. נסו שוב בעוד כמה דקות', 429);
    const user = await this.service.validateToken(token);
    if (!user) throw new UnauthorizedException('נדרשת התחברות');
    await this.service.changePassword(user, token, body);
  }

  @Post('profile')
  @HttpCode(200)
  async profile(@Body() raw: unknown, @Headers('x-session-token') token?: string) {
    const { value, error } = updateProfileSchema.validate(normalizeProfileInput(raw), { convert: false, stripUnknown: false });
    if (error) throw new BadRequestException('שם לא תקין או שדות אסורים');
    return this.service.updateProfile(token, value.name);
  }

  @Get('me')
  async me(@Headers('x-session-token') token?: string) {
    const user = await this.service.validateToken(token);
    if (!user) throw new UnauthorizedException('נדרשת התחברות');
    return { id: user.id, email: user.email, name: user.name ?? null, role: user.role, mustChangePassword: user.mustChangePassword };
  }
}
