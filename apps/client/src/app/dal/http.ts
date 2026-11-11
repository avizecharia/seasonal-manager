/** DAL (צד לקוח): הדלת היחידה לרשת. כל קריאת fetch עוברת כאן. */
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

export async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(data.message ?? 'שגיאה בשמירה', Array.isArray(data.errors) ? data.errors : []);
  }
  return res.json();
}
