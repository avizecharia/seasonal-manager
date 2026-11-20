/**
 * Deterministic fixed-syntax interpreter for the purchase chat lane.
 * Test-only fallback: the product path is natural Hebrew AI. This parser never
 * invents values - every name it emits is copied verbatim from the user text,
 * which the reducer's literal-mention guard re-verifies.
 */
import { GoodsType } from "@seasonal-manager/shared-types";
import { clean } from "./Assistant.proposal-fields";

type LineCmd = {
  product: string;
  boxCount: number;
  itemsPerBox: number;
  unitCost?: number;
  boxPriceCents?: number;
};
export type FakePurchaseInterpretation =
  | ({ kind: "update" } & Record<string, unknown>)
  | { kind: "clarify" | "cancel" };

const NUM = /^[0-9]+$/;
const MONEY = /^[0-9]+(?:\.[0-9]+)?$/;
const EXACT_MONEY = /^[0-9]+(?:\.[0-9]{1,2})?$/;

const parseLine = (body: string): LineCmd | null => {
  const parts = body.split("|").map((p) => clean(p));
  if (parts.length !== 4) return null;
  const [product, boxes, perBox, price] = parts;
  if (!product || !NUM.test(boxes) || !NUM.test(perBox)) return null;
  const boxCount = Number(boxes);
  const itemsPerBox = Number(perBox);
  const boxMatch = /^מחיר קרטון ([0-9.]+)$/u.exec(price);
  if (boxMatch) {
    if (!EXACT_MONEY.test(boxMatch[1])) return null; // exact basis: max 2 decimals
    return {
      product,
      boxCount,
      itemsPerBox,
      boxPriceCents: Math.round(Number(boxMatch[1]) * 100),
    };
  }
  const unitMatch = /^מחיר ([0-9.]+)$/u.exec(price);
  // Max two decimals on any stated price: never round a user's price silently.
  if (!unitMatch || !MONEY.test(unitMatch[1]) || !EXACT_MONEY.test(unitMatch[1]))
    return null;
  return { product, boxCount, itemsPerBox, unitCost: Number(unitMatch[1]) };
};

/** Fixed syntax, one command per line:
 *   עונה: <name>
 *   ספק: <existing supplier name>
 *   ספק חדש: <name> [טלפון <phone>]
 *   בלי ספק חדש
 *   סוג: רגיל | סוג: קונסיגנציה [<percent>]
 *   שורה: <product> | <boxCount> | <itemsPerBox> | מחיר <unitCost>
 *   שורה: <product> | <boxCount> | <itemsPerBox> | מחיר קרטון <boxPrice>
 *   החלף שורות: <line body> [; <line body>...]
 *   מחק שורה: <product>
 *   בטל את הרכישה
 * Anything else -> clarify. */
export function fakePurchaseInterpreter(content: string): FakePurchaseInterpretation {
  const text = clean(content);
  if (/^(?:בטל|בטל את ההצעה|בטל את הרכישה|בטל את הרכישה החדשה)[.!?]?$/u.test(text))
    return { kind: "cancel" };
  const update: Record<string, unknown> = {};
  let matched = false;
  for (const rawLine of content.split(/\r?\n/)) {
    const line = clean(rawLine);
    if (!line) continue;
    let m: RegExpExecArray | null;
    if ((m = /^עונה: (.+)$/u.exec(line))) {
      update.season = m[1];
      matched = true;
    } else if ((m = /^ספק חדש: (.+?)(?: טלפון ([0-9+\-\s]{7,20}))?$/u.exec(line))) {
      update.newSupplier = {
        name: m[1],
        ...(m[2] ? { phone: clean(m[2]) } : {}),
      };
      matched = true;
    } else if (/^בלי ספק חדש$/u.test(line)) {
      update.clearNewSupplier = true;
      matched = true;
    } else if ((m = /^ספק: (.+)$/u.exec(line))) {
      update.supplier = m[1];
      matched = true;
    } else if ((m = /^סוג: (רגיל|קונסיגנציה)(?: ([0-9.]+))?$/u.exec(line))) {
      update.type = m[1] === "רגיל" ? GoodsType.Regular : GoodsType.Consignment;
      if (m[1] === "קונסיגנציה" && m[2] !== undefined)
        update.consignmentPercent = Number(m[2]);
      if (m[1] === "רגיל") update.consignmentPercent = null;
      matched = true;
    } else if ((m = /^שורה: (.+)$/u.exec(line))) {
      const parsed = parseLine(m[1]);
      if (!parsed) return { kind: "clarify" };
      update.addLines = [...((update.addLines as LineCmd[]) ?? []), parsed];
      matched = true;
    } else if ((m = /^החלף שורות: (.+)$/u.exec(line))) {
      const bodies = m[1].split(";").map((b) => clean(b));
      const parsed = bodies.map(parseLine);
      if (parsed.some((p) => p === null)) return { kind: "clarify" };
      update.setLines = parsed as LineCmd[];
      matched = true;
    } else if ((m = /^מחק שורה: (.+)$/u.exec(line))) {
      update.removeProducts = [
        ...((update.removeProducts as string[]) ?? []),
        m[1],
      ];
      matched = true;
    } else {
      return { kind: "clarify" };
    }
  }
  if (!matched) return { kind: "clarify" };
  return { kind: "update", ...update };
}
