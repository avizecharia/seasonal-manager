import { BadRequestException, Body, Controller, ForbiddenException, Get, HttpCode, HttpException, Post, Req, Res, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { normalizeProfileInput, updateProfileSchema } from '@seasonal-manager/shared-types';
import type { Request, Response } from 'express';
import { ChangePasswordInput, Credentials, ForgotPasswordInput, ResetPasswordInput, changePasswordSchema, credentialsSchema, forgotPasswordSchema, resetPasswordSchema } from '@seasonal-manager/shared-types';
import { JoiValidationPipe } from '../../Shared/Helpers/JoiValidation.pipe';
import { currentUserId } from '../../Shared/Tenant/Tenant.helpers';
import {
  SESSION_COOKIE, clearedCookie, createIpLimiter, isSecure, mailerStatusRemote, proxyAuthCall, readCookie, sessionCookie, trustedClientIp,
} from '../Helpers/Auth.helpers';
import { assertProfileRequest } from '../Helpers/Profile.csrf';
import { AuthService } from '../Service/Auth.servise';

const signupLimit = createIpLimiter(10, 60 * 60_000);
const loginLimit = createIpLimiter(30, 15 * 60_000);
const changePasswordLimit = createIpLimiter(20, 15 * 60_000);
const forgotPasswordLimit = createIpLimiter(5, 15 * 60_000);
const resetPasswordLimit = createIpLimiter(10, 15 * 60_000);
// Only the platform-verified client IP feeds the limiters; a raw x-forwarded-for is never trusted.

const asHttpError = (status: number, body: Record<string, unknown>): HttpException =>
  new HttpException(typeof body['message'] === 'string' ? body['message'] : 'שגיאה', status);

@Controller('auth')
export class AuthController {
  constructor(private readonly service: AuthService) {}

  /**
   * User creation is admin-only. The caller's session is forwarded to the security service, which
   * verifies the admin role; the response is the new user only, without a session token, so the
   * admin stays signed in as themselves and the new user signs in with the temporary password.
   */
  @Post('signup')
  @HttpCode(201)
  async signup(@Body(new JoiValidationPipe(credentialsSchema)) body: Credentials, @Req() req: Request) {
    if (!signupLimit(trustedClientIp(req))) throw new HttpException('יותר מדי הרשמות. נסו שוב מאוחר יותר', 429);
    if (await this.service.isRemoteMode()) {
      const token = readCookie(req.headers.cookie, SESSION_COOKIE);
      const out = await proxyAuthCall('signup', { clientIp: trustedClientIp(req), body, token }).catch(() => { throw new ServiceUnavailableException('שירות האבטחה אינו זמין, נסו שוב בעוד רגע'); });
      if (out.status !== 201) throw asHttpError(out.status, out.body);
      return out.body['user'];
    }
    if (!(await this.service.isAdmin(currentUserId()))) throw new ForbiddenException('רק מנהל יכול ליצור משתמשים');
    const { user } = await this.service.signup(body);
    return user;
  }

  @Post('login')
  @HttpCode(200)
  async login(@Body(new JoiValidationPipe(credentialsSchema)) body: Credentials, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    if (!loginLimit(trustedClientIp(req))) throw new HttpException('יותר מדי ניסיונות. נסו שוב בעוד כמה דקות', 429);
    if (await this.service.isRemoteMode()) {
      const out = await proxyAuthCall('login', { clientIp: trustedClientIp(req), body }).catch(() => { throw new ServiceUnavailableException('שירות האבטחה אינו זמין, נסו שוב בעוד רגע'); });
      if (out.status !== 200 || typeof out.body['token'] !== 'string') throw asHttpError(out.status, out.body);
      res.setHeader('Set-Cookie', sessionCookie(out.body['token'] as string, isSecure(req)));
      return out.body['user'];
    }
    const { user, token } = await this.service.login(body);
    res.setHeader('Set-Cookie', sessionCookie(token, isSecure(req)));
    return user;
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    if (await this.service.isRemoteMode()) {
      // The session is only invalidated when the security service confirms the revocation.
      // If it is unreachable the cookie is kept and the client is told to retry: silently
      // clearing the cookie would strand a still-valid server session and read as a logout.
      const token = readCookie(req.headers.cookie, SESSION_COOKIE);
      const out = token ? await proxyAuthCall('logout', { clientIp: trustedClientIp(req), token }).catch(() => undefined) : undefined;
      if (token && (!out || (out.status !== 204 && out.status !== 200))) {
        throw new ServiceUnavailableException('ההתנתקות נכשלה, נסו שוב בעוד רגע');
      }
    }
    res.setHeader('Set-Cookie', clearedCookie(isSecure(req)));
  }

  /**
   * Authenticated password change. The security service verifies the current password, clears the
   * forced-change flag and revokes every other session of this user; the changing session stays valid.
   */
  @Post('change-password')
  @HttpCode(204)
  async changePassword(@Body(new JoiValidationPipe(changePasswordSchema)) body: ChangePasswordInput, @Req() req: Request) {
    if (!changePasswordLimit(trustedClientIp(req))) throw new HttpException('יותר מדי ניסיונות. נסו שוב בעוד כמה דקות', 429);
    if (await this.service.isRemoteMode()) {
      const token = readCookie(req.headers.cookie, SESSION_COOKIE);
      if (!token) throw new UnauthorizedException('נדרשת התחברות');
      const out = await proxyAuthCall('change-password', { clientIp: trustedClientIp(req), body, token }).catch(() => { throw new ServiceUnavailableException('שירות האבטחה אינו זמין, נסו שוב בעוד רגע'); });
      if (out.status !== 204) throw asHttpError(out.status, out.body);
      return;
    }
    await this.service.changePassword(currentUserId(), body);
  }

  /**
   * Anonymous recovery request, proxied to the security service in remote mode. Always the same
   * 204 whether or not the email is registered. Local mode (the pre-cutover fallback) has no mail
   * integration: one honest 503, identical for every email. Dev and production run remote mode.
   */
  @Post('forgot-password')
  @HttpCode(204)
  async forgotPassword(@Body(new JoiValidationPipe(forgotPasswordSchema)) body: ForgotPasswordInput, @Req() req: Request) {
    if (!forgotPasswordLimit(trustedClientIp(req))) throw new HttpException('יותר מדי ניסיונות. נסו שוב בעוד כמה דקות', 429);
    if (await this.service.isRemoteMode()) {
      const out = await proxyAuthCall('forgot-password', { clientIp: trustedClientIp(req), body }).catch(() => { throw new ServiceUnavailableException('שירות האבטחה אינו זמין, נסו שוב בעוד רגע'); });
      if (out.status !== 204) throw asHttpError(out.status, out.body);
      return;
    }
    throw new ServiceUnavailableException('שחזור סיסמה במייל אינו זמין כרגע');
  }

  /** Redeems an emailed recovery token; the security service validates it and answers 400 when invalid/expired. */
  @Post('reset-password')
  @HttpCode(204)
  async resetPassword(@Body(new JoiValidationPipe(resetPasswordSchema)) body: ResetPasswordInput, @Req() req: Request) {
    if (!resetPasswordLimit(trustedClientIp(req))) throw new HttpException('יותר מדי ניסיונות. נסו שוב בעוד כמה דקות', 429);
    if (await this.service.isRemoteMode()) {
      const out = await proxyAuthCall('reset-password', { clientIp: trustedClientIp(req), body }).catch(() => { throw new ServiceUnavailableException('שירות האבטחה אינו זמין, נסו שוב בעוד רגע'); });
      if (out.status !== 204) throw asHttpError(out.status, out.body);
      return;
    }
    throw new ServiceUnavailableException('שחזור סיסמה במייל אינו זמין כרגע');
  }

  @Post('profile')
  @HttpCode(200)
  async profile(@Body() raw: unknown, @Req() req: Request) {
    assertProfileRequest(req);
    const { value, error } = updateProfileSchema.validate(normalizeProfileInput(raw), { convert: false, stripUnknown: false });
    if (error) throw new BadRequestException('שם לא תקין או שדות אסורים');
    if (await this.service.isRemoteMode()) {
      const token = readCookie(req.headers.cookie, SESSION_COOKIE);
      if (!token) throw new UnauthorizedException('נדרשת התחברות');
      const out = await proxyAuthCall('profile', { clientIp: trustedClientIp(req), body: value, token }).catch(() => { throw new ServiceUnavailableException('לא ניתן לאשר את השמירה. רעננו את הפרטים לפני ניסיון נוסף'); });
      if (out.status !== 200) throw asHttpError(out.status, out.body);
      return out.body;
    }
    return this.service.updateProfile(currentUserId(), value.name);
  }

  /**
   * Admin-only status of the recovery-mail sender, for the header badge. Remote mode only (the
   * security service owns the record); the caller's role is verified through the same introspection
   * every authenticated call uses. Returns state and timestamps only, never user data or secrets.
   */
  @Get('mail-status')
  async mailStatus(@Req() req: Request) {
    if (!(await this.service.isRemoteMode())) return { state: 'unknown', since: null, lastOkAt: null, pausedUntil: null, configured: false };
    const token = readCookie(req.headers.cookie, SESSION_COOKIE);
    if (!token) throw new UnauthorizedException('נדרשת התחברות');
    const who = await proxyAuthCall('me', { clientIp: trustedClientIp(req), token }).catch(() => { throw new ServiceUnavailableException('שירות האבטחה אינו זמין, נסו שוב בעוד רגע'); });
    if (who.status !== 200) throw asHttpError(who.status, who.body);
    if (who.body['role'] !== 'admin') throw new ForbiddenException('רק מנהל יכול לראות את מצב שליחת המיילים');
    return mailerStatusRemote().catch(() => { throw new ServiceUnavailableException('שירות האבטחה אינו זמין, נסו שוב בעוד רגע'); });
  }

  @Get('me')
  async me(@Req() req: Request) {
    if (await this.service.isRemoteMode()) {
      const token = readCookie(req.headers.cookie, SESSION_COOKIE);
      if (!token) throw new UnauthorizedException('נדרשת התחברות');
      const out = await proxyAuthCall('me', { clientIp: trustedClientIp(req), token }).catch(() => { throw new ServiceUnavailableException('שירות האבטחה אינו זמין, נסו שוב בעוד רגע'); });
      if (out.status !== 200) throw asHttpError(out.status, out.body);
      return out.body;
    }
    // Local identity read on the flip boundary must not trust a cached 'local' mode.
    if (!(await this.service.localAcceptanceAllowed())) {
      throw new ServiceUnavailableException('תחזוקה זמנית, נסו שוב בעוד דקה');
    }
    return this.service.me(currentUserId());
  }
}
