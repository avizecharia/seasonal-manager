export class ApiError extends Error {
  constructor(message: string, readonly errors: string[] = []) {
    super(message);
  }
}

export async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

async function throwApiError(res: Response): Promise<never> {
  const data = await res.json().catch(() => ({}));
  throw new ApiError(data.message ?? 'שגיאה בשמירה', Array.isArray(data.errors) ? data.errors : []);
}

export async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) return throwApiError(res);
  return res.json();
}

export async function patch(url: string): Promise<void> {
  const res = await fetch(url, { method: 'PATCH' });
  if (!res.ok) await throwApiError(res);
}
