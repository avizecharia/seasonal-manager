import { Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { runAsUser } from '../../Shared/Tenant/Tenant.helpers';
import { readCookie, readSession } from './Auth.helpers';
import { PUBLIC_AUTH_PATHS, SESSION_COOKIE } from '../Route/Auth.route';

@Injectable()
export class AuthMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction) {
    const userId = readSession(readCookie(req.headers.cookie, SESSION_COOKIE));
    if (userId) return runAsUser(userId, next);
    if (PUBLIC_AUTH_PATHS.some((path) => req.originalUrl.split('?')[0].endsWith(path))) return next();
    res.status(401).json({ message: 'נדרשת התחברות', statusCode: 401 });
  }
}
