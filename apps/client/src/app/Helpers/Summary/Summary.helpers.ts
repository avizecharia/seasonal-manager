import { SeasonSummary, SummaryBreakdown } from '@seasonal-manager/shared-types';
import { formatDate, formatMoney } from '@seasonal-manager/client-utils';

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



export interface BreakdownRow {
  id: string;
  title: string;
  detail: string;
  amount: number;
}

export interface BreakdownView {
  intro: string;
  rows: BreakdownRow[];
  emptyText: string;
}

const money = (n: number) => formatMoney(n);

export function breakdownView(key: string, s: SeasonSummary, b: SummaryBreakdown): BreakdownView {
  const sales = b.sales ?? [];
  const goods = b.goods ?? [];
  const spoilage = b.spoilage ?? [];
  const expenses = b.expenses ?? [];
  if (key === 'paymentsReceived' || key === 'paymentsDelivered') {
    const direction = key === 'paymentsReceived' ? 'from_customer' : 'to_supplier';
    return {
      intro: 'לפי העונה שאליה שויך התשלום, לא לפי תאריך התשלום. כולל צ\'קים עתידיים מיד, גם לפני פירעון. הסכום אינו מעיד על כסף שכבר עבר בבנק.',
      emptyText: 'אין תשלומים מהסוג הזה בעונה הזו',
      rows: (b.payments ?? []).filter((p) => p.direction === direction).map((p) => ({
        id: `payment-${p.id}`, title: p.partyName || p.customerName,
        detail: `${formatDate(p.paidAt)}${p.method === 'check' ? ` | צ'ק${p.dueDate ? ` | פירעון ${formatDate(p.dueDate)}` : ''}` : ''}`,
        amount: p.amount,
      })),
    };
  }
  const goodsRows = (lines: typeof goods): BreakdownRow[] => lines.map((g) => ({
    id: `g${g.receiptId}-${g.productName}`,
    title: `${g.productName} - ${g.supplierName}`,
    detail: `${formatDate(g.date)} | ${g.itemCount} יחידות x ${money(g.unitCost)}`,
    amount: g.amount,
  }));
  switch (key) {
    case 'revenue':
      return {
        intro: 'כל המכירות וההזמנות בעונה, בלי טיוטות. סכום כל שורה: כמות x מחיר ליחידה.',
        emptyText: 'אין מכירות בעונה הזו',
        rows: sales.map((x) => ({ id: `s${x.id}`, title: `${x.customerName} - ${x.productName}`, detail: `${formatDate(x.date)} | ${x.quantity} יחידות x ${money(x.unitPrice)}`, amount: x.amount })),
      };
    case 'goodsCost':
      return {
        intro: 'רכישות רגילות שהגיעו למלאי, כולל מה שעוד לא נמכר. סכום כל שורה: יחידות x עלות ליחידה.',
        emptyText: 'אין רכישות רגילות שהגיעו בעונה הזו',
        rows: goodsRows(goods),
      };
    case 'expenses':
      return {
        intro: 'הוצאות שוטפות שנרשמו בעונה (דלק, רכב, שכירות ועוד).',
        emptyText: 'אין הוצאות שוטפות בעונה הזו',
        rows: expenses.map((e) => ({ id: `e${e.id}`, title: e.description, detail: formatDate(e.date), amount: e.amount })),
      };
    case 'consignmentOwed':
      return {
        intro: 'חוב לספק בקונסיגנציה נוצר רק במכירה: אחוז הספק x מחיר המכירה.',
        emptyText: 'אין מכירות מקונסיגנציה בעונה הזו',
        rows: sales.filter((x) => x.consignmentPercent != null).map((x) => ({
          id: `c${x.id}`,
          title: `${x.supplierName} - ${x.productName}`,
          detail: `${formatDate(x.date)} | מכירה ${money(x.amount)} x ${x.consignmentPercent}%`,
          amount: x.owedAmount,
        })),
      };
    case 'totalExpenses':
      return {
        intro: 'סכום שלוש ההוצאות. לחיצה על כל אחת מהן בנפרד מציגה את הרשומות שלה.',
        emptyText: '',
        rows: [
          { id: 't1', title: 'הוצאות סחורה', detail: `${goods.length} רשומות`, amount: s.goodsCost },
          { id: 't2', title: 'הוצאות שוטפות', detail: `${expenses.length} רשומות`, amount: s.expenses },
          { id: 't3', title: 'חוב לספקים (קונסיגנציה)', detail: `${sales.filter((x) => x.consignmentPercent != null).length} מכירות`, amount: s.consignmentOwed },
        ],
      };
    case 'profit':
      return {
        intro: 'הכנסות פחות כל ההוצאות.',
        emptyText: '',
        rows: [
          { id: 'p1', title: 'הכנסות ממכירות', detail: 'פלוס', amount: s.revenue },
          { id: 'p2', title: 'הוצאות סחורה', detail: 'מינוס', amount: -s.goodsCost },
          { id: 'p3', title: 'הוצאות שוטפות', detail: 'מינוס', amount: -s.expenses },
          { id: 'p4', title: 'חוב לספקים (קונסיגנציה)', detail: 'מינוס', amount: -s.consignmentOwed },
        ],
      };
    default:
      return {
        intro: 'סחורה רגילה שסגרת כמקולקלת בסגירת עונה. עלות הסחורה כבר כלולה בהוצאות הסחורה, וזה רק פירוט.',
        emptyText: 'אין סחורה שסומנה כהפסד בעונה הזו',
        rows: goodsRows(spoilage),
      };
  }
}
