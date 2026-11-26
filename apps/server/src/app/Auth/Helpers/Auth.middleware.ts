import { Injectable, NestMiddleware, Optional } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { DataSource } from 'typeorm';
import { runAsUser } from '../../Shared/Tenant/Tenant.helpers';
import {
  PASSWORD_CHANGE_PATHS, PUBLIC_AUTH_PATHS, SESSION_COOKIE, SecurityUnavailableError, clearedCookie, ensureLocalUserRow,
  exchangeLegacySession, introspectRemote, isSecure, localAcceptanceAllowed, readCookie, readSession, remoteAuthMode, sessionCookie,
} from './Auth.helpers';

const UNAUTHORIZED = { message: 'נדרשת התחברות', statusCode: 401 };
const MUST_CHANGE_PASSWORD = { message: 'יש להחליף סיסמה לפני המשך', statusCode: 403 };
const SECURITY_DOWN = { message: 'שירות האבטחה אינו זמין, נסו שוב בעוד רגע', statusCode: 503 };
const CUTOVER_IN_PROGRESS = { message: 'תחזוקה זמנית, נסו שוב בעוד דקה', statusCode: 503 };

const pathAllowedWhilePasswordChange = (url: string): boolean => {
  const path = url.split('?')[0];
  return PASSWORD_CHANGE_PATHS.some((allowed) => path.endsWith(allowed));
};

@Injectable()
export class AuthMiddleware implements NestMiddleware {
  constructor(@Optional() private readonly dataSource?: DataSource) {}

  /** Users whose app-DB registry row was already verified by this instance. */
  private readonly ensured = new Set<number>();

  async use(req: Request, res: Response, next: NextFunction): Promise<void> {
    let remote: boolean;
    try {
      remote = await remoteAuthMode(this.dataSource);
    } catch {
      // Mode unreadable: fail closed rather than trusting either side blindly.
      res.status(503).json(SECURITY_DOWN);
      return;
    }
    if (!remote) return this.localUse(req, res, next, this.dataSource);

    const token = readCookie(req.headers.cookie, SESSION_COOKIE);
    if (!token) {
      if (PUBLIC_AUTH_PATHS.some((path) => req.originalUrl.split('?')[0].endsWith(path))) return next();
      res.status(401).json(UNAUTHORIZED);
      return;
    }
    try {
      let identity = await introspectRemote(token);
      if (!identity) {
        // Transparent exchange: a still-valid legacy HMAC session becomes a revocable opaque one, login preserved.
        const legacy = readSession(token);
        if (legacy) {
          const exchanged = await exchangeLegacySession(legacy.userId, token, legacy.iat);
          if (exchanged.kind === 'minted') {
            res.setHeader('Set-Cookie', sessionCookie(exchanged.token, isSecure(req)));
            identity = { userId: legacy.userId, email: exchanged.email, role: exchanged.role, mustChangePassword: exchanged.mustChangePassword };
          } else if (exchanged.kind === 'reused') {
            identity = { userId: legacy.userId, email: exchanged.email, role: exchanged.role, mustChangePassword: exchanged.mustChangePassword };
          }
        }
      }
      if (!identity) {
        // Dead cookie (revoked or expired server-side, e.g. after a password change on another
        // device): clear it so the browser stops presenting it, and treat the request as
        // anonymous so public auth paths stay reachable - otherwise re-login is blocked for
        // the whole cookie lifetime even though the credentials themselves are fine.
        res.setHeader('Set-Cookie', clearedCookie(isSecure(req)));
        if (PUBLIC_AUTH_PATHS.some((path) => req.originalUrl.split('?')[0].endsWith(path))) return next();
        res.status(401).json(UNAUTHORIZED);
        return;
      }
      if (identity.mustChangePassword && !pathAllowedWhilePasswordChange(req.originalUrl)) {
        res.status(403).json(MUST_CHANGE_PASSWORD);
        return;
      }
      if (!this.ensured.has(identity.userId)) {
        if (!this.dataSource) throw new SecurityUnavailableError('app database unavailable');
        await ensureLocalUserRow(this.dataSource, identity.userId, identity.email);
        this.ensured.add(identity.userId);
      }
      runAsUser(identity.userId, next);
    } catch (e) {
      if (e instanceof SecurityUnavailableError) {
        res.status(503).json(SECURITY_DOWN);
        return;
      }
      throw e;
    }
  }

  private async localUse(req: Request, res: Response, next: NextFunction, dataSource?: DataSource): Promise<void> {
    const legacy = readSession(readCookie(req.headers.cookie, SESSION_COOKIE));
    const userId = legacy?.userId ?? null;
    if (userId) {
      // Fail closed at the flip: a cutover freeze means this instance only missed the mode row
      // through its TTL cache. Legacy HMAC tokens must stop being accepted immediately.
      if (dataSource && !(await localAcceptanceAllowed(dataSource))) { // no dataSource: unit tests only, no DB to consult
        res.status(503).json(CUTOVER_IN_PROGRESS);
        return;
      }
      if (dataSource) {
        const rows = (await dataSource.query('SELECT "mustChangePassword" FROM "app_user" WHERE "id" = $1', [userId])) as { mustChangePassword: boolean }[];
        if (rows[0]?.mustChangePassword && !pathAllowedWhilePasswordChange(req.originalUrl)) {
          res.status(403).json(MUST_CHANGE_PASSWORD);
          return;
        }
      }
      return runAsUser(userId, next);
    }
    if (PUBLIC_AUTH_PATHS.some((path) => req.originalUrl.split('?')[0].endsWith(path))) return next();
    res.status(401).json(UNAUTHORIZED);
  }
}
