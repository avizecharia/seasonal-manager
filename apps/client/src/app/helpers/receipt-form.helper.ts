import { GoodsType, GRADE_LABELS, Product } from '@seasonal-manager/shared-types';

export interface LineState { productId: string; boxCount: string; itemsPerBox: string }
export const emptyLine = (): LineState => ({ productId: '', boxCount: '', itemsPerBox: '' });
export const today = () => new Date().toISOString().slice(0, 10);
export const productLabel = (p: Product) => (p.grade ? `${p.name} - ${GRADE_LABELS[p.grade]}` : p.name);

/** ממיר את מצב הטופס (מחרוזות) לקלט ל-API. שדה ריק נשאר לא מוגדר ונתפס בוולידציה. */
export function formToInput(f: {
  seasonId: string; supplierId: string; type: GoodsType; percent: string; unitCost: string; receivedAt: string; lines: LineState[];
}): unknown {
  const n = (s: string) => (s.trim() === '' ? undefined : Number(s));
  const input: Record<string, unknown> = {
    seasonId: n(f.seasonId), supplierId: n(f.supplierId), type: f.type, receivedAt: f.receivedAt,
    lines: f.lines.map((l) => ({ productId: n(l.productId), boxCount: n(l.boxCount), itemsPerBox: n(l.itemsPerBox) })),
  };
  if (f.type === GoodsType.Consignment) input['consignmentPercent'] = n(f.percent);
  else if (n(f.unitCost) !== undefined) input['unitCost'] = n(f.unitCost);
  return input;
}
