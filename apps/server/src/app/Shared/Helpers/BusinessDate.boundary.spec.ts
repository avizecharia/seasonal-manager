import { israelDayAnchor, DAY_MS } from './BusinessDate.helpers';

const z = (iso: string) => Date.parse(iso);
const day = (d: string) => Date.parse(`${d}T00:00:00Z`);

describe('israelDayAnchor: exact Asia/Jerusalem day boundary', () => {
  // Summer (IDT, UTC+3): local midnight of 2026-09-10 is 2026-09-09T21:00:00Z.
  it('summer: 23:59:59.999 stays on the day, 00:00:00.000 starts the next day', () => {
    expect(israelDayAnchor(z('2026-09-09T20:59:59.999Z'))).toBe(day('2026-09-09'));
    expect(israelDayAnchor(z('2026-09-09T21:00:00.000Z'))).toBe(day('2026-09-10'));
    expect(israelDayAnchor(z('2026-09-09T21:00:00.000Z')) - israelDayAnchor(z('2026-09-09T20:59:59.999Z'))).toBe(DAY_MS);
  });
  // Winter (IST, UTC+2): local midnight of 2026-02-20 is 2026-02-19T22:00:00Z.
  it('winter: 23:59:59.999 stays on the day, 00:00:00.000 starts the next day', () => {
    expect(israelDayAnchor(z('2026-02-19T21:59:59.999Z'))).toBe(day('2026-02-19'));
    expect(israelDayAnchor(z('2026-02-19T22:00:00.000Z'))).toBe(day('2026-02-20'));
  });
  // DST starts Friday 2026-03-27 at 02:00 local (clocks 02:00 -> 03:00). Midnight 03-27 is still UTC+2 (03-26T22:00Z).
  it('spring-forward day: boundaries use +2 at its start and +3 at its end', () => {
    expect(israelDayAnchor(z('2026-03-26T21:59:59.999Z'))).toBe(day('2026-03-26'));
    expect(israelDayAnchor(z('2026-03-26T22:00:00.000Z'))).toBe(day('2026-03-27'));
    // 03-27 ends at local midnight under +3: 2026-03-27T21:00:00Z (a 23 hour day).
    expect(israelDayAnchor(z('2026-03-27T20:59:59.999Z'))).toBe(day('2026-03-27'));
    expect(israelDayAnchor(z('2026-03-27T21:00:00.000Z'))).toBe(day('2026-03-28'));
  });
  // DST ends Sunday 2026-10-25 at 02:00 IDT (clocks 02:00 -> 01:00, so 01:00-02:00 repeats). Midnight 10-25 is still UTC+3 (10-24T21:00Z).
  it('fall-back day: boundaries use +3 at its start and +2 at its end', () => {
    expect(israelDayAnchor(z('2026-10-24T20:59:59.999Z'))).toBe(day('2026-10-24'));
    expect(israelDayAnchor(z('2026-10-24T21:00:00.000Z'))).toBe(day('2026-10-25'));
    // 10-25 ends at local midnight under +2: 2026-10-25T22:00:00Z (a 25 hour day).
    expect(israelDayAnchor(z('2026-10-25T21:59:59.999Z'))).toBe(day('2026-10-25'));
    expect(israelDayAnchor(z('2026-10-25T22:00:00.000Z'))).toBe(day('2026-10-26'));
  });
  it('the repeated local hour on fall-back day does not change the day', () => {
    expect(israelDayAnchor(z('2026-10-24T22:30:00Z'))).toBe(day('2026-10-25')); // 01:30 IDT (first pass)
    expect(israelDayAnchor(z('2026-10-24T23:30:00Z'))).toBe(day('2026-10-25')); // 01:30 IST (second pass)
  });
});
