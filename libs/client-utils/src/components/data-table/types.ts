import { ReactNode } from 'react';

export interface Column<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  sortValue?: (row: T) => string | number;
  primary?: boolean;
  badge?: boolean;
  truncate?: number;
}

export interface SortState {
  key: string;
  dir: 1 | -1;
}
