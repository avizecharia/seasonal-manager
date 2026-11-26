import { render, screen, waitFor } from '@testing-library/react';
import { MailerAlert, mailerAlertText } from './MailerAlert';

const respond = (status: number, body: unknown) => {
  globalThis.fetch = vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
};
const dead = { state: 'token_dead', since: 1, lastOkAt: null, pausedUntil: null, configured: true };

describe('התראת שליחת מיילים למנהל', () => {
  it('מנהל רואה התראה כשהשולח חסום', async () => {
    respond(200, dead);
    render(<MailerAlert enabled />);
    expect((await screen.findByRole('alert')).textContent).toContain('מושבתת');
  });
  it('לא מנהל: אין בקשה בכלל ואין התראה', async () => {
    respond(200, dead);
    render(<MailerAlert enabled={false} />);
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });
  it('תקין, לא ידוע, לא מוגדר או כשל בקריאה: שקט', async () => {
    for (const [st, body] of [[200, { ...dead, state: 'ok' }], [200, { ...dead, state: 'unknown' }], [200, { ...dead, configured: false }], [403, {}], [503, {}]] as const) {
      respond(st, body);
      const { container, unmount } = render(<MailerAlert enabled />);
      await waitFor(() => expect(globalThis.fetch).toHaveBeenCalled());
      await new Promise((r) => setTimeout(r, 10));
      expect(container.textContent).toBe('');
      unmount();
    }
  });
  it('השהיה עקב מכסה מציגה שעת סיום', () => {
    expect(mailerAlertText({ ...dead, state: 'rate_limited', pausedUntil: Date.UTC(2026, 0, 1, 12, 30) })).toContain('מושהית');
  });
});
