import { ForbiddenException } from '@nestjs/common';
import type { Request } from 'express';

/** Forwarded headers are client input, not an origin allowlist. The Netlify
 * wrapper sends requests over loopback and replaces Host with its local port.
 * Only this exact dev deployment may use its fixed HTTPS origin in that case. */
export function assertCustomerSaveRequest(req: Request, env: NodeJS.ProcessEnv = process.env) {
  if (req.headers['x-proposal-request'] !== '1' || !req.is('application/json')) throw new ForbiddenException();
  const origin = req.headers.origin;
  if (!origin) return;
  let parsed: URL;
  try { parsed = new URL(origin); } catch { throw new ForbiddenException(); }
  if (parsed.origin !== origin || !['http:', 'https:'].includes(parsed.protocol)) throw new ForbiddenException();
  const peer = req.socket.remoteAddress;
  const loopback = peer === '127.0.0.1' || peer === '::1' || peer === '::ffff:127.0.0.1';
  const localHost = /^(127\.0\.0\.1|localhost|\[::1\]):[1-9][0-9]{0,4}$/.test(req.headers.host ?? '');
  if (env['SITE_NAME'] === 'seasonal-manager-dev' && env['ASSISTANT_CUSTOMER_ENV'] === 'seasonal-manager-dev' && loopback && localHost && origin === 'https://seasonal-manager-dev.netlify.app') return;
  if (parsed.host === req.headers.host && parsed.protocol === `${req.protocol}:`) return;
  if (env['NODE_ENV'] === 'test' && loopback && localHost && origin === 'http://127.0.0.1:4290') return;
  throw new ForbiddenException();
}
