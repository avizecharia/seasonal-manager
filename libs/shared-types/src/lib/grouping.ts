export function groupRows<Row, Group>(
  rows: Row[], keyOf: (row: Row) => string,
  create: (row: Row, key: string) => Group,
  add: (group: Group, row: Row) => void,
): Group[] {
  const groups = new Map<string, Group>();
  for (const row of rows) {
    const key = keyOf(row);
    let group = groups.get(key);
    if (group === undefined) {
      group = create(row, key);
      groups.set(key, group);
    }
    add(group, row);
  }
  return [...groups.values()];
}
