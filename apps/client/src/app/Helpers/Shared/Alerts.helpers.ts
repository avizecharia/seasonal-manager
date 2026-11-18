export const ALERTS_CHANGED = 'alerts-changed';

export const checkAlertText = (customerName: string, amount: string, daysLeft: number, dueDate: string) =>
  daysLeft < 0
    ? `צ'ק של ${customerName} על ${amount} ממתין לפירעון מאז ${dueDate}`
    : `צ'ק של ${customerName} על ${amount} ממתין לפירעון ${daysLeft === 0 ? 'היום' : daysLeft === 1 ? 'מחר' : `בעוד ${daysLeft} ימים`} (${dueDate})`;
