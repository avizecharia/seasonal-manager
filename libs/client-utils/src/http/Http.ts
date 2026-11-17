export const UNAUTHORIZED_EVENT = 'seasonal-manager:unauthorized';

function notifyIfUnauthorized(res: Response) {
  if (res.status === 401 && !res.url.includes('/api/auth/')) window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
}

export class ApiError extends Error {
  constructor(message: string, readonly errors: string[] = [], readonly status?: number) {
    super(message);
  }
}

/** Read failure carrying the HTTP status, so callers can react to a specific one (e.g. 404 = record is gone). */
export class HttpStatusError extends Error {
  constructor(readonly status: number) {
    super(String(status));
  }
}

/** True when a request failed because the record no longer exists (deleted, or never visible to this user). */
export const isNotFoundError = (error: unknown): boolean =>
  (error instanceof HttpStatusError && error.status === 404) || (error instanceof ApiError && error.status === 404);

/**
 * True when no usable server verdict arrived, so on a mutation the outcome is UNKNOWN and the record's
 * status must be checked before any retry: a connection drop (fetch TypeError), an abort/timeout,
 * an unreadable response body after a possible commit, or a proxy 502/503/504 (the upstream may have
 * committed even though the proxy reported failure). Never a server "no" - a 4xx is a definitive answer.
 */
export const isUncertainOutcome = (error: unknown): boolean =>
  error instanceof TypeError ||
  error instanceof SyntaxError ||
  (typeof DOMException !== 'undefined' && error instanceof DOMException && error.name === 'AbortError') ||
  (error instanceof ApiError && (error.status === 502 || error.status === 503 || error.status === 504));

/**
 * A panel's 404 does not by itself prove its record was deleted (the failing endpoint may 404 for a related
 * record, e.g. a missing season). Probe the record's own endpoint: true only when the record itself is gone.
 */
export const confirmGone = (probe: () => Promise<unknown>): Promise<boolean> =>
  probe().then(() => false).catch((error) => isNotFoundError(error));

export async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  notifyIfUnauthorized(res);
  if (!res.ok) throw new HttpStatusError(res.status);
  return res.json();
}

async function throwApiError(res: Response): Promise<never> {
  notifyIfUnauthorized(res);
  const data = await res.json().catch(() => ({}));
  throw new ApiError(data.message ?? 'שגיאה בשמירה', Array.isArray(data.errors) ? data.errors : [], res.status);
}

export async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) return throwApiError(res);
  return res.json();
}

async function sendWithoutBody(method: 'PATCH' | 'DELETE', url: string): Promise<void> {
  const res = await fetch(url, { method });
  if (!res.ok) await throwApiError(res);
}

export const patch = (url: string) => sendWithoutBody('PATCH', url);

export const remove = (url: string) => sendWithoutBody('DELETE', url);

export async function post(url: string, body?: unknown): Promise<void> {
  const res = await fetch(url, body === undefined ? { method: 'POST' } : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) await throwApiError(res);
}

/** PATCH with a JSON body where the response has no content (204). */
export async function patchBody(url: string, body: unknown): Promise<void> {
  const res = await fetch(url, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) await throwApiError(res);
}

/** DELETE that returns a JSON result body. */
export async function deleteJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { method: 'DELETE' });
  if (!res.ok) await throwApiError(res);
  return res.json();
}

export async function patchJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) return throwApiError(res);
  return res.json();
               }
