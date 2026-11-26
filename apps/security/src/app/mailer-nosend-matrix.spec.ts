import { createMailer } from './mailer';
// No-send control matrix: which env combinations yield a live provider (Gmail first, then Brevo fallback).
const gmail = { GMAIL_CLIENT_ID: 'c', GMAIL_CLIENT_SECRET: 's', GMAIL_REFRESH_TOKEN: 'r' };
describe('mailer provider selection / no-send matrix', () => {
  it('nothing configured: no provider', () => expect(createMailer({})).toBeNull());
  it('MAIL_FROM unset disables BOTH Gmail and Brevo even with every credential present', () => {
    expect(createMailer({ ...gmail, MAIL_API_KEY: 'k' } as NodeJS.ProcessEnv)).toBeNull();
  });
  it('Brevo fallback is live with only MAIL_API_KEY + MAIL_FROM (no Gmail vars)', () => {
    expect(createMailer({ MAIL_API_KEY: 'k', MAIL_FROM: 'a@example.test' } as NodeJS.ProcessEnv)).not.toBeNull();
  });
  it('Gmail is live with its trio + MAIL_FROM', () => {
    expect(createMailer({ ...gmail, MAIL_FROM: 'a@example.test' } as NodeJS.ProcessEnv)).not.toBeNull();
  });
  it('incomplete Gmail trio without Brevo key: no provider', () => {
    expect(createMailer({ GMAIL_CLIENT_ID: 'c', GMAIL_REFRESH_TOKEN: 'r', MAIL_FROM: 'a@example.test' } as NodeJS.ProcessEnv)).toBeNull();
  });
});
