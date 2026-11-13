export const UNAUTHORIZED_EVENT = 'seasonal-manager:unauthorized';

function notifyIfUnauthorized(res: Response) {
  if (res.status === 401 && !res.url.includes('/api/auth/')) window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
}

export class ApiError extends Error {
  constructor(message: string, readonly errors: string[] = []) {
    super(message);
  }
}

export async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  notifyIfUnauthorized(res);
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

async function throwApiError(res: Response): Promise<never> {
  notifyIfUnauthorized(res);
  const data = await res.json().catch(() => ({}));
  throw new ApiError(data.message ?? 'שגיאה בשמירה', Array.isArray(data.errors) ? data.errors : []);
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
