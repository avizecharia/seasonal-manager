import { Body, Controller, Get, HttpCode, HttpException, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Credentials, credentialsSchema } from '@seasonal-manager/shared-types';
import { JoiValidationPipe } from '../../Shared/Helpers/JoiValidation.pipe';
import { currentUserId } from '../../Shared/Tenant/Tenant.helpers';
import { clearedCookie, createIpLimiter, sessionCookie } from '../Helpers/Auth.helpers';
import { AUTH_ROUTE } from '../Route/Auth.route';
import { AuthService } from '../Service/Auth.servise';

const signupLimit = createIpLimiter(10, 60 * 60_000);
const loginLimit = createIpLimiter(30, 15 * 60_000);
const isSecure = (req: Request) => req.secure || req.headers['x-forwarded-proto'] === 'https';
const clientKey = (req: Request) => String(req.headers['x-forwarded-for'] ?? req.ip).split(',')[0].trim();

@Controller(AUTH_ROUTE)
export class AuthController {
  constructor(private readonly service: AuthService) {}

  @Post('signup')
  @HttpCode(201)
  async signup(@Body(new JoiValidationPipe(credentialsSchema)) body: Credentials, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    if (!signupLimit(clientKey(req))) throw new HttpException('יותר מדי הרשמות. נסו שוב מאוחר יותר', 429);
    const { user, token } = await this.service.signup(body);
    res.setHeader('Set-Cookie', sessionCookie(token, isSecure(req)));
    return user;
  }

  @Post('login')
  @HttpCode(200)
  async login(@Body(new JoiValidationPipe(credentialsSchema)) body: Credentials, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    if (!loginLimit(clientKey(req))) throw new HttpException('יותר מדי ניסיונות. נסו שוב בעוד כמה דקות', 429);
    const { user, token } = await this.service.login(body);
    res.setHeader('Set-Cookie', sessionCookie(token, isSecure(req)));
    return user;
  }

  @Post('logout')
  @HttpCode(204)
  logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    res.setHeader('Set-Cookie', clearedCookie(isSecure(req)));
  }

  @Get('me')
  me() {
    return this.service.me(currentUserId());
  }
}
