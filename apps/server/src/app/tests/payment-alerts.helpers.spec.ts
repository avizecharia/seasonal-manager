import { toDueChecks, todayInIsrael } from '../Payment/Helpers/Payment.helpers';
import { PaymentEntity } from '../entities/entities';
import { PaymentDirection } from '@seasonal-manager/shared-types';
describe('check alerts both directions', () => {
    it('includes due-today and overdue, excludes redeemed/undated/far future, with explicit party', () => {
        const row = (id: number, direction: PaymentDirection, dueDate: string | null, redeemedAt: string | null = null) => ({ id, direction, dueDate, redeemedAt, amount: id, customer: { name: 'לקוח' }, supplier: { name: 'ספק' } } as PaymentEntity);
        const result = toDueChecks([
            row(1, PaymentDirection.FromCustomer, '2026-11-16'), row(2, PaymentDirection.ToSupplier, '2026-11-16'),
            row(3, PaymentDirection.ToSupplier, '2026-11-15'), row(4, PaymentDirection.ToSupplier, '2026-12-01'),
            row(5, PaymentDirection.ToSupplier, null), row(6, PaymentDirection.ToSupplier, '2026-11-16', '2026-11-16'),
        ], '2026-11-16');
        expect(result.map(p => p.id)).toEqual([3, 1, 2]);
        expect(result.find(p => p.id === 2)).toMatchObject({ direction: 'to_supplier', partyName: 'ספק', daysLeft: 0 });
        expect(result.find(p => p.id === 1)).toMatchObject({ direction: 'from_customer', partyName: 'לקוח', daysLeft: 0 });
    });
    it('uses Israel calendar day at UTC midnight boundary', () => {
        jest.useFakeTimers().setSystemTime(new Date('2026-11-16T22:30:00Z'));
        expect(todayInIsrael()).toBe('2026-11-17');
        jest.useRealTimers();
    });
});
describe('Israel alert calendar boundaries with fixed clock', () => {
    afterEach(() => jest.useRealTimers());
    it.each([
        ['2026-11-16T21:59:59Z', '2026-11-16'], ['2026-11-16T22:00:00Z', '2026-11-17'],
        ['2026-07-01T20:59:59Z', '2026-07-01'], ['2026-07-01T21:00:00Z', '2026-07-02'],
        ['2026-03-26T21:59:59Z', '2026-03-26'], ['2026-03-26T22:00:00Z', '2026-03-27'],
        ['2026-10-24T20:59:59Z', '2026-10-24'], ['2026-10-24T21:00:00Z', '2026-10-25'],
    ])('at %s uses %s and exact day offsets', (instant, expectedDay) => {
        jest.useFakeTimers().setSystemTime(new Date(instant));
        const today = todayInIsrael();
        expect(today).toBe(expectedDay);
        const date = (days: number) => new Date(Date.parse(`${expectedDay}T12:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
        const rows = [-1, 0, 5, 7, 8].map((days, i) => ({ id: i + 1, direction: PaymentDirection.FromCustomer, dueDate: date(days), amount: (i + 1) * 10, customer: { name: 'QA' } } as PaymentEntity));
        expect(toDueChecks(rows, today).map(p => [p.amount, p.daysLeft])).toEqual([[10, -1], [20, 0], [30, 5], [40, 7]]);
    });
});
