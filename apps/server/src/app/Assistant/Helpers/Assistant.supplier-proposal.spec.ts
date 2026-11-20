import {
  applySupplierProposalInterpretation,
  newSupplierProposal,
  supplierProposalPreview,
  SUPPLIER_LABELS,
} from './Assistant.supplier-proposal';
import { fakeSupplierInterpretation } from './Assistant.supplier-fake';
import { validateSupplierInput, type ProposalContext, type SupplierProposalCatalogRow } from '@seasonal-manager/shared-types';

const ctx: ProposalContext = { ownerId: 2, conversationId: 5, draftId: 'draft-1' };
const catalog: SupplierProposalCatalogRow[] = [
  { ownerId: 2, name: 'ספק קיים', archived: false },
  { ownerId: 2, name: 'ספק ארכיון', archived: true },
  { ownerId: 9, name: 'ספק של מישהו אחר', archived: false },
];
const turn = (text: string, revision: number, state = newSupplierProposal(ctx)) =>
  applySupplierProposalInterpretation(state, fakeSupplierInterpretation(text), text, revision, ctx, catalog);

describe('Assistant.supplier-proposal (מסלול ספק בצ׳אט - שכבה טהורה)', () => {
  it('יוצר הצעה קשורה להקשר; הקשר זר נדחה', () => {
    const p = newSupplierProposal(ctx);
    expect(p.revision).toBe(0);
    expect(p.fields).toEqual({});
    expect(() => supplierProposalPreview(p, { ...ctx, ownerId: 7 }, catalog)).toThrow();
  });

  it('תחביר קבוע: שם מתעדכן ומוכן לבדיקה בלבד, בלי שמירה', () => {
    const r = turn('שם: משה כהן', 0);
    expect(r.outcome).toBe('updated');
    expect(r.state.fields.name).toBe('משה כהן');
    expect(r.state.revision).toBe(1);
    expect(r.preview.readyForReview).toBe(true);
    expect(r.preview.saved).toBe(false);
    expect(r.reply).toContain('לא נשמר ספק');
  });

  it('ולידציה משותפת: אותה הודעת טלפון כמו בטופס הקיים', () => {
    const form = validateSupplierInput({ name: 'משה כהן', phone: 'abc' });
    expect(form).toEqual({ ok: false, errors: expect.arrayContaining(['מספר טלפון לא תקין']) });
    const r = turn('טלפון: abc', 0);
    expect(r.outcome).toBe('rejected');
    expect(r.state.fields.phone).toBeUndefined();
    expect(r.state.revision).toBe(0);
  });

  it('שם כפול חוסם בדיקה - גם שם פעיל וגם שם בארכיון', () => {
    for (const name of ['ספק קיים', 'ספק ארכיון']) {
      const r = turn(`שם: ${name}`, 0);
      expect(r.outcome).toBe('updated');
      expect(r.preview.readyForReview).toBe(false);
      expect(r.preview.issues).toContain('duplicate_name');
      expect(r.preview.question).toBe(SUPPLIER_LABELS.duplicateNameQuestion);
    }
  });

  it('שם של משתמש אחר לא נחשב כפילות ולא נחשף', () => {
    const r = turn('שם: ספק של מישהו אחר', 0);
    expect(r.preview.issues).not.toContain('duplicate_name');
    expect(r.preview.readyForReview).toBe(true);
  });

  it('מחיקת טלפון בבקשה מפורשת בלבד', () => {
    const withPhone = turn('טלפון: 050-1234567', 0).state;
    const r = applySupplierProposalInterpretation(
      withPhone, fakeSupplierInterpretation('מחק את הטלפון'), 'מחק את הטלפון', 1, ctx, catalog);
    expect(r.outcome).toBe('updated');
    expect(r.state.fields.phone).toBeUndefined();
  });

  it('משפט חופשי שלא נאמר ממש נדחה (שומר אזכור מילולי)', () => {
    const r = applySupplierProposalInterpretation(
      newSupplierProposal(ctx), { kind: 'update', fields: { name: 'שם אחר לגמרי' } }, 'שם: משה כהן', 0, ctx, catalog);
    expect(r.outcome).toBe('rejected');
    expect(r.state.revision).toBe(0);
  });

  it('למ"ד תחילית לשם עברי היא ראיה דקדוקית תקפה', () => {
    const r = applySupplierProposalInterpretation(
      newSupplierProposal(ctx), { kind: 'update', fields: { name: 'דוד' } }, 'שם: לדוד', 0, ctx, catalog);
    expect(r.outcome).toBe('updated');
    expect(r.state.fields.name).toBe('דוד');
  });

  it('גבולות מילה: טלפון בתוך מספר ארוך יותר נדחה', () => {
    const r = applySupplierProposalInterpretation(
      newSupplierProposal(ctx), { kind: 'update', fields: { phone: '0501234567' } }, 'טלפון: 90501234567', 0, ctx, catalog);
    expect(r.outcome).toBe('rejected');
  });

  it('ביטול מפורש סוגר את ההצעה; עדכון נוסף נדחה', () => {
    const cancelled = turn('בטל את ההצעה', 0);
    expect(cancelled.outcome).toBe('cancelled');
    expect(cancelled.state.cancelled).toBe(true);
    const after = applySupplierProposalInterpretation(
      cancelled.state, { kind: 'update', fields: { name: 'משה' } }, 'שם: משה', 2, ctx, catalog);
    expect(after.outcome).toBe('rejected');
  });

  it('ביטול ללא ניסוח מפורש נדחה', () => {
    const r = applySupplierProposalInterpretation(
      newSupplierProposal(ctx), { kind: 'cancel' }, 'תודה רבה', 0, ctx, catalog);
    expect(r.outcome).toBe('rejected');
    expect(r.state.cancelled).toBe(false);
  });

  it('revision לא תואם נדחה בלי שינוי', () => {
    const r = turn('שם: משה כהן', 7);
    expect(r.outcome).toBe('rejected');
    expect(r.state.revision).toBe(0);
  });

  it('אותו שם שוב נחשב unchanged', () => {
    const s = turn('שם: משה כהן', 0).state;
    const r = applySupplierProposalInterpretation(
      s, { kind: 'update', fields: { name: 'משה כהן' } }, 'שם: משה כהן', 1, ctx, catalog);
    expect(r.outcome).toBe('unchanged');
    expect(r.state.revision).toBe(1);
  });

  it('בלי שם מוצגת שאלת השם; clarify מחזיר את השאלה הנוכחית', () => {
    const r = applySupplierProposalInterpretation(
      newSupplierProposal(ctx), { kind: 'clarify' }, 'מה חסר?', 0, ctx, catalog);
    expect(r.outcome).toBe('clarify');
    expect(r.reply).toBe(SUPPLIER_LABELS.missingNameQuestion);
  });

  it('תווי בקרה בטקסט נדחים', () => {
    const r = applySupplierProposalInterpretation(
      newSupplierProposal(ctx), { kind: 'update', fields: { name: 'משה' } }, 'שם: משה', 0, ctx, catalog);
    expect(r.outcome).toBe('rejected');
  });
});
