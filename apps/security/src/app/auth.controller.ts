import { BadRequestException, Body, Controller, ForbiddenException, Get, Headers, HttpCode, HttpException, Post, Req, UnauthorizedException } from '@nestjs/common';
import { normalizeProfileInput, updateProfileSchema } from '@seasonal-manager/shared-types';
import type { Request } from 'express';
import { ChangePasswordInput, Credentials, ForgotPasswordInput, ResetPasswordInput, changePasswordSchema, credentialsSchema, forgotPasswordSchema, resetPasswordSchema } from '@seasonal-manager/shared-types';
import { JoiValidationPipe } from './validation.pipe';
import { createIpLimiter, safeEqual } from './auth.helpers';
import { SecurityService } from './security.service';

const signupLimit = createIpLimiter(10, 60 * 60_000);
const loginLimit = createIpLimiter(30, 15 * 60_000);
const changePasswordLimit = createIpLimiter(20, 15 * 60_000);
const forgotPasswordLimit = createIpLimiter(5, 15 * 60_000);
const resetPasswordLimit = createIpLimiter(10, 15 * 60_000);
/** The app server proves the client's IP over the authenticated service-to-service hop; without the key this header is never trusted. */
const clientKey = (req: Request) => String(req.headers['x-client-ip'] ?? req.ip).split(',')[0].trim();

/** Public auth surface. Server-to-server only: the app proxies here; browsers never call this service directly (no CORS, no cookies). */
@Controller('auth')
export class SecurityAuthController {
  constructor(private readonly service: SecurityService) {}

  /** Every endpoint requires the shared internal key: anonymous direct calls to this site learn and do nothing. */
  private assertInternal(key: string | undefined): void {
    if (!safeEqual(key, process.env['INTERNAL_KEY'])) throw new UnauthorizedException();
  }

  /**
   * User creation is admin-only: the caller's session token must belong to an admin, so the app
   * forwards it as x-session-token like any authenticated call. The response carries only the new
   * user - no session token - because the admin stays signed in as themselves and the new user
   * signs in with their temporary password, which they are then forced to replace.
   */
  @Post('signup')
  @HttpCode(201)
  async signup(@Body(new JoiValidationPipe(credentialsSchema)) body: Credentials, @Headers('x-session-token') token: string | undefined, @Headers('x-internal-key') key: string | undefined, @Req() req: Request) {
    this.assertInternal(key);
    if (!signupLimit(clientKey(req))) throw new HttpException('יותר מדי הרשמות. נסו שוב מאוחר יותר', 429);
    const caller = await this.service.validateToken(token);
    if (!caller) throw new UnauthorizedException('נדרשת התחברות');
    if (caller.role !== 'admin') throw new ForbiddenException('רק מנהל יכול ליצור משתמשים');
    return this.service.createUser(body);
  }

  @Post('login')
  @HttpCode(200)
  login(@Body(new JoiValidationPipe(credentialsSchema)) body: Credentials, @Headers('x-internal-key') key: string | undefined, @Req() req: Request) {
    this.assertInternal(key);
    if (!loginLimit(clientKey(req))) throw new HttpException('יותר מדי ניסיונות. נסו שוב בעוד כמה דקות', 429);
    return this.service.login(body);
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@Headers('x-session-token') token: string | undefined, @Headers('x-internal-key') key?: string) {
    this.assertInternal(key);
    await this.service.logout(token);
  }

  @Post('change-password')
  @HttpCode(204)
  async changePassword(@Body(new JoiValidationPipe(changePasswordSchema)) body: ChangePasswordInput, @Headers('x-session-token') token: string | undefined, @Headers('x-internal-key') key: string | undefined, @Req() req: Request) {
    this.assertInternal(key);
    if (!changePasswordLimit(clientKey(req))) throw new HttpException('יותר מדי ניסיונות. נסו שוב בעוד כמה דקות', 429);
    // The session token is validated inside the auth write lock together with the password check.
    await this.service.changePassword(token, body);
  }

  /**
   * Anonymous recovery request. Every email gets the same bounded work - validate and durably
   * enqueue - and the same fast 204; account lookup, token minting and delivery all happen in the
   * internal drain. Only global mail misconfiguration (identical for every email) changes the answer.
   */
  @Post('forgot-password')
  @HttpCode(204)
  async forgotPassword(@Body(new JoiValidationPipe(forgotPasswordSchema)) body: ForgotPasswordInput, @Headers('x-internal-key') key: string | undefined, @Req() req: Request) {
    this.assertInternal(key);
    if (!forgotPasswordLimit(clientKey(req))) throw new HttpException('יותר מדי ניסיונות. נסו שוב בעוד כמה דקות', 429);
    await this.service.requestPasswordResetAndDeliver(body.email);
  }

  /** Redeems an emailed token: the token is spent only here, never by merely opening the link. */
  @Post('reset-password')
  @HttpCode(204)
  async resetPassword(@Body(new JoiValidationPipe(resetPasswordSchema)) body: ResetPasswordInput, @Headers('x-internal-key') key: string | undefined, @Req() req: Request) {
    this.assertInternal(key);
    if (!resetPasswordLimit(clientKey(req))) throw new HttpException('יותר מדי ניסיונות. נסו שוב בעוד כמה דקות', 429);
    await this.service.resetPassword(body.token, body.newPassword);
  }

  @Post('profile')
  @HttpCode(200)
  async profile(@Body() raw: unknown, @Headers('x-session-token') token: string | undefined, @Headers('x-internal-key') key?: string) {
    this.assertInternal(key);
    const { value, error } = updateProfileSchema.validate(normalizeProfileInput(raw), { convert: false, stripUnknown: false });
    if (error) throw new BadRequestException('שם לא תקין או שדות אסורים');
    return this.service.updateProfile(token, value.name);
  }

  @Get('me')
  async me(@Headers('x-session-token') token: string | undefined, @Headers('x-internal-key') key?: string) {
    this.assertInternal(key);
    const user = await this.service.validateToken(token);
    if (!user) throw new UnauthorizedException('נדרשת התחברות');
    return { id: user.id, email: user.email, name: user.name ?? null, role: user.role, mustChangePassword: user.mustChangePassword };
  }
}
