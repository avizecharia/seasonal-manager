import { RESET_SUBJECT, resetHtmlBody, resetTextBody } from './mailer';

// Wording approved by the user (WhatsApp 2026-11-26 09:28:45 reply to the 09:23 draft). Wording only, not a send approval.
const URL_ = 'https://example.test/reset-password?token=abc';
const MAQAF = '\u05be';

describe('reset email wording', () => {
  it('keeps the approved subject', () => {
    expect(RESET_SUBJECT).toBe('איפוס סיסמה - ניהול עסק');
  });

  it('plain text is exactly the approved text', () => {
    expect(resetTextBody(URL_)).toBe(
      [
        'שלום,',
        'התקבלה בקשה לאיפוס הסיסמה בחשבונך.',
        `לאיפוס הסיסמה פתח את הקישור הבא, שתקף ל${MAQAF}30 דקות מרגע יצירתו ולשימוש חד${MAQAF}פעמי:`,
        URL_,
        'אם ביקשת כמה פעמים, השתמש בהודעה האחרונה.',
        'אם לא ביקשת איפוס, אפשר להתעלם מהמייל. הסיסמה לא תשתנה.',
      ].join('\n'),
    );
  });

  it('html carries the same sentences and a clickable link', () => {
    const html = resetHtmlBody(URL_);
    const text = html.replace(/<br>/g, '\n').replace(/<a href="[^"]*">([^<]*)<\/a>/g, '$1').replace(/<[^>]+>/g, '');
    expect(text).toBe(resetTextBody(URL_));
    expect(html).toContain(`<a href="${URL_}">`);
  });
});
