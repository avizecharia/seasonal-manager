import { groupRows } from './grouping';

describe('groupRows', () => {
  it('preserves insertion order and aggregates all matching rows', () => {
    const rows = [{ key: 'b', n: 2 }, { key: 'a', n: 5 }, { key: 'b', n: 3 }];
    expect(groupRows(rows, (r) => r.key, (_, key) => ({ key, total: 0 }), (g, r) => { g.total += r.n; })).toEqual([{ key: 'b', total: 5 }, { key: 'a', total: 5 }]);
  });
  it('returns an empty list without creating a group', () => {
    expect(groupRows([], () => '', () => ({}), () => {})).toEqual([]);
  });
});
