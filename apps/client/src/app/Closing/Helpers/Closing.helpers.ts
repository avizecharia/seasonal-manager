import { ClosingAction, ClosingItem, ClosingResult } from '@seasonal-manager/shared-types';

export const ACTION_LABELS: Record<ClosingAction, string> = {
  [ClosingAction.Keep]: 'נשמר לעונה הבאה',
  [ClosingAction.Spoil]: 'התקלקל - הפסד',
  [ClosingAction.Discard]: 'קונסיגנציה - נזרק',
};

export const itemText = (item: ClosingItem) =>
  `${item.productName}${item.gradeLabel ? ` ${item.gradeLabel}` : ''} - ${item.supplierName} - ${item.itemCount} יחידות`;

export const resultText = (r: ClosingResult) =>
  `הסגירה בוצעה: ${r.kept} נשמרו${r.nextSeasonName ? ` ל${r.nextSeasonName}` : ''}, ${r.spoiled} נרשמו כהפסד, ${r.discarded} קונסיגנציה נזרקה.`;
