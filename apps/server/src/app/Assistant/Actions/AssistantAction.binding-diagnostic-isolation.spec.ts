import { resolveActionCandidates } from './AssistantAction.candidate';

jest.mock('./AssistantAction.consumption', () => ({
  ...jest.requireActual('./AssistantAction.consumption'),
  consumedActionClauseWhy: () => { throw new Error('diagnostic boom'); },
}));

const f = (p: string, value: string | number, evidence = String(value)) => ({ path: p, value, evidence });
const pay = (fields: unknown[]) => ({ outcome: 'propose', candidates: [{ kind: 'payment.customer', fields }] });

describe('a throwing detail builder never changes the reply or the code', () => {
  it('binding exit: same clarification and code, static fallback sub', async () => {
    const T = 'UIQA לקוח שילם 50 שקל במזומן בתאריך 26.11.2026';
    const seen: [string, unknown][] = [];
    const bad = pay([f('customer', 'UIQA לקוח'), f('method', 'cash', 'במזומן'), f('amount', 50, '50 שקל'), f('paidAt', '2026-11-26', '26.11.2026')]);
    const out = await resolveActionCandidates(bad, T, (async (c: { kind: string }) => [{ kind: c.kind }]) as never, (code, detail) => { seen.push([code, detail]); });
    expect(out.actions).toBeUndefined();
    expect(out.clarification).toBe('ambiguous');
    expect(seen).toHaveLength(1);
    expect(seen[0][0]).toBe('clause_binding');
    expect(seen[0][1]).toEqual({ sub: 'not_consumed' });
  });
});
