import { SeasonSummary } from '@seasonal-manager/shared-types';

export interface SummaryItem {
  key: string;
  label: string;
  amount: number;
  sign: 'plus' | 'minus' | 'total' | 'info';
}

export const summaryItems = (s: SeasonSummary): SummaryItem[] => {
  const totalExpenses = Math.round((s.goodsCost + s.consignmentOwed + s.expenses) * 100) / 100;
  return [
    { key: 'revenue', label: 'הכנסות ממכירות', amount: s.revenue, sign: 'plus' },
    { key: 'goodsCost', label: 'הוצאות סחורה (רכישות רגילות, כולל מה שלא נמכר)', amount: s.goodsCost, sign: 'minus' },
    { key: 'expenses', label: 'הוצאות שוטפות', amount: s.expenses, sign: 'minus' },
    { key: 'consignmentOwed', label: 'חוב לספקים (קונסיגנציה)', amount: s.consignmentOwed, sign: 'minus' },
    { key: 'totalExpenses', label: 'סה"כ הוצאות', amount: totalExpenses, sign: 'minus' },
    { key: 'profit', label: 'רווח כולל', amount: s.profit, sign: 'total' },
    { key: 'spoilageLoss', label: 'מתוכו: הפסד על סחורה שלא עוברת לעונה הבא (להצגה בלבד)', amount: s.spoilageLoss, sign: 'info' },
  ];
};

