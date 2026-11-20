export const ALERTS_CHANGED = 'alerts-changed';

/** Stock- or alert-affecting mutations call this after a successful save so open banners refetch. */
export const dispatchAlertsChanged = () => window.dispatchEvent(new Event(ALERTS_CHANGED));

export const checkAlertText = (customerName: string, amount: string, daysLeft: number, dueDate: string) =>
  daysLeft < 0
    ? `צ'ק של ${customerName} על ${amount} ממתין לפירעון מאז ${dueDate}`
    : `צ'ק של ${customerName} על ${amount} ממתין לפירעון ${daysLeft === 0 ? 'היום' : daysLeft === 1 ? 'מחר' : `בעוד ${daysLeft} ימים`} (${dueDate})`;
export const lowStockAlertText = (productName: string, kind: string, availableBoxes: number, threshold: number) =>
  availableBoxes === 0
    ? `אזל מהמלאי: ${productName}${kind}`
    : `מלאי נמוך: ${productName}${kind} - נותרו ${availableBoxes} קרטונים (סף ${threshold})`;

export const lowStockKind = (speciesLabel?: string | null, gradeLabel?: string | null) => {
  const parts = [speciesLabel, gradeLabel].filter(Boolean);
  return parts.length ? ` (${parts.join(', ')})` : '';
};
