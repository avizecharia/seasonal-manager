import { ForbiddenException } from '@nestjs/common';
import type { Request } from 'express';
/** Cookie-authenticated profile writes require a non-simple request, including when Origin is absent. */
export function assertProfileRequest(req: Request, env: NodeJS.ProcessEnv = process.env) {
  if (req.headers['x-profile-request'] !== '1' || !req.is('application/json')) throw new ForbiddenException();
  const origin = req.headers.origin;
  if (!origin) return;
  let url: URL;
  try { url = new URL(origin); } catch { throw new ForbiddenException(); }
  if (url.origin !== origin || !['http:', 'https:'].includes(url.protocol)) throw new ForbiddenException();
  const loopback = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '');
  const localHost = /^(127\.0\.0\.1|localhost|\[::1\]):[1-9][0-9]{0,4}$/.test(req.headers.host ?? '');
  if (env['SITE_NAME'] === 'seasonal-manager-dev' && loopback && localHost && origin === 'https://seasonal-manager-dev.netlify.app') return;
  if (url.host === req.headers.host && url.protocol === `${req.protocol}:`) return;
  throw new ForbiddenException();
}
