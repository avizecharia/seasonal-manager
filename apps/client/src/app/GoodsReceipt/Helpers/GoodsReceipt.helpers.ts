export interface LineState { productId: string; boxCount: string; itemsPerBox: string; resetTick?: number }
export const emptyLine = (): LineState => ({ productId: '', boxCount: '', itemsPerBox: '', resetTick: 0 });
export const today = () => new Date().toISOString().slice(0, 10);

export function formToInput(f: {
  seasonId: string; purchaseId: string; unitCost: string; receivedAt: string; lines: LineState[];
}): unknown {
  const n = (s: string) => (s.trim() === '' ? undefined : Number(s));
  const input: Record<string, unknown> = {
    seasonId: n(f.seasonId), purchaseId: n(f.purchaseId), receivedAt: f.receivedAt,
    lines: f.lines.map((l) => ({ productId: n(l.productId), boxCount: n(l.boxCount), itemsPerBox: n(l.itemsPerBox) })),
  };
  if (n(f.unitCost) !== undefined) input['unitCost'] = n(f.unitCost);
  return input;
}
