import { SeasonSummary } from '@seasonal-manager/shared-types';

export interface SummaryItem {
  key: string;
  label: string;
  amount: number;
  sign: 'plus' | 'minus' | 'total' | 'info';
}

export const summaryItems = (s: SeasonSummary): SummaryItem[] => [
  { key: 'revenue', label: 'הכנסות ממכירות', amount: s.revenue, sign: 'plus' },
  { key: 'goodsCost', label: 'עלות רכישות רגילות (כולל מה שלא נמכר)', amount: s.goodsCost, sign: 'minus' },
  { key: 'consignmentOwed', label: 'חוב לספקים (קונסיגנציה)', amount: s.consignmentOwed, sign: 'minus' },
  { key: 'expenses', label: 'הוצאות', amount: s.expenses, sign: 'minus' },
  { key: 'profit', label: 'רווח כולל', amount: s.profit, sign: 'total' },
  { key: 'spoilageLoss', label: 'מתוכו: הפסד על סחורה רטובה שהתקלקלה (להצגה בלבד)', amount: s.spoilageLoss, sign: 'info' },
];
