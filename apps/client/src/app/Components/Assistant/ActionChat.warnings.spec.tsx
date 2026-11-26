import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { writeFileSync, readFileSync } from 'fs';
import { ActionChat } from './ActionChat';
import { fetchMessages } from '../../Services/Assistant/Assistant.dal';
vi.mock('../../Services/Assistant/Assistant.dal', () => ({ fetchMessages: vi.fn() }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const css = readFileSync('/tmp/pushrepo/apps/client/src/styles.css', 'utf8');
const scenarios: [string, string, Record<string, unknown>][] = [
  ['customer-hard-delete', 'הלקוח לקוח דמה יימחק לצמיתות, לא ניתן לשחזר', { id: 5, archived: false }],
  ['customer-archive', 'הלקוח לקוח דמה יועבר לארכיון', { id: 6, archived: true }],
  ['season-close-new-season', 'סגירת מלאי עונה, תיווצר עונה חדשה לא פעילה "ארבעת המינים 2027". הפעולה לכל קרטון נקבעת לפי כללי האפליקציה ולא ניתן לבטל', { season: 'ארבעת המינים 2026', nextSeason: 'ארבעת המינים 2027', nextSeasonExists: false, createsNextSeason: true, kept: 1, spoiled: 0, discarded: 0, items: [{ boxId: 2, action: 'keep', carryOver: true, goodsType: 'regular', itemCount: 20, gradeLabel: 'א', lossAmount: 0 }] }],
];
describe('ActionChat preview render (real component, mocked network, jsdom DOM + app CSS)', () => {
  it.each(scenarios)('%s', async (name, title, data) => {
    vi.mocked(fetchMessages).mockResolvedValue([]);
    vi.stubGlobal('fetch', vi.fn(async (path: string) => new Response(JSON.stringify(path.endsWith('/status') ? { mode: 'synthetic_dev_only' } : { reply: 'מוכן לבדיקה', review: { confirmationId: 'r', fingerprint: 'f', expiresAt: Date.now() + 60000, items: [{ title, data }] } }), { status: 200, headers: { 'content-type': 'application/json' } })));
    const { container } = render(<ActionChat conversation={1} currentSeasonId={1} />);
    fireEvent.change(screen.getByLabelText('בקשת פעולה בשיחה'), { target: { value: 'בקשת דמה' } });
    fireEvent.click(screen.getByText('בדוק בקשה'));
    expect((await screen.findByText(title)).tagName).toBe('H4');
    expect(container.textContent).not.toMatch(/nextSeasonExists|createsNextSeason/); writeFileSync('/tmp/render-' + name + '.html', `<!doctype html><html dir="rtl" lang="he"><head><meta charset="utf-8"><style>${css}</style></head><body style="width:760px;padding:16px">${container.innerHTML}</body></html>`);
  });
});
