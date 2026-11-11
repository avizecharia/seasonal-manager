import { ReactNode } from 'react';

export interface Column<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  /** אם מוגדר, אפשר למיין לפי העמודה (לחיצה על הכותרת). */
  sortValue?: (row: T) => string | number;
  /** בכרטיס במובייל: העמודה הראשית מוצגת ככותרת הכרטיס, השאר כשורות. */
  primary?: boolean;
  /** בכרטיס במובייל: עמודה שמוצגת בפינת הכותרת (למשל תג). */
  badge?: boolean;
  /** חיתוך טקסט ארוך בתא (מספר תווים). עובד כשהתא מחזיר מחרוזת. */
  truncate?: number;
}

export interface SortState {
  key: string;
  dir: 1 | -1;
}
