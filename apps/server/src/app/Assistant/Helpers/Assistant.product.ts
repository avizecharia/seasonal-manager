import { ProductAvailabilityRow } from '@seasonal-manager/shared-types';
import { ComposePart } from './Assistant.compose';
import { cleanLabel } from './Assistant.tools';

/**
 * Matches the user's own words to the user's own product names. The model never chooses a row: the server resolves the words
 * and shows the real name it matched. Normalization is conservative and only builds candidate forms to compare; stored names are never rewritten.
 */
const FINALS: Record<string, string> = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };
const PREFIX_LETTERS = 'והבלמכש';
const PLURAL_ENDINGS = ['ימ', 'ות'];
const MIN_USER_TOKEN = 3;
const MAX_NAMES_SHOWN = 5;

export function normalizeText(s: string): string {
  return s
    .normalize('NFC')
    .replace(/[\u0591-\u05c7]/g, '')
    .toLowerCase()
    .replace(/[ךםןףץ]/g, (c) => FINALS[c])
    .replace(/[^\p{L}\p{Nd}]+/gu, ' ')
    .trim();
}

export const tokensOf = (s: string): string[] => normalizeText(s).split(' ').filter(Boolean);

/** The token itself, plus forms without up to two leading prefix letters or one plural ending. A prefix is only removed when 3 letters remain. */
export function candidateForms(token: string): Set<string> {
  const out = new Set<string>([token]);
  const bases = [token];
  let cur = token;
  for (let i = 0; i < 2; i++) {
    if (cur.length >= 4 && PREFIX_LETTERS.includes(cur[0])) {
      cur = cur.slice(1);
      out.add(cur);
      bases.push(cur);
    } else break;
  }
  for (const b of bases) for (const e of PLURAL_ENDINGS) if (b.length >= e.length + 2 && b.endsWith(e)) out.add(b.slice(0, -e.length));
  return out;
}

const intersects = (a: Set<string>, b: Set<string>) => [...a].some((x) => b.has(x));

/** The query counts as written by the user only when it is part of the user's latest message (after normalization). */
export function isFromMessage(query: string, latestUserMessage: string): boolean {
  const q = normalizeText(query);
  return q.length > 0 && ` ${normalizeText(latestUserMessage)} `.includes(` ${q} `);
}

export type ProductResolution =
  | { kind: 'one'; name: string; rows: ProductAvailabilityRow[] }
  | { kind: 'many'; names: string[] }
  | { kind: 'none' };

const keyOf = (r: ProductAvailabilityRow) => (r.productId !== undefined && r.productId !== null ? `id:${r.productId}` : `name:${normalizeText(r.productName ?? '')}`);

/** Resolves free text (the user's words) to the user's products. Several different products matching is never guessed between. */
export function resolveProduct(rows: ProductAvailabilityRow[], text: string): ProductResolution {
  const userForms = tokensOf(text).filter((t) => t.length >= MIN_USER_TOKEN).map(candidateForms);
  if (userForms.length === 0) return { kind: 'none' };
  const groups = new Map<string, ProductAvailabilityRow[]>();
  for (const r of rows) {
    if (!r) continue;
    const k = keyOf(r);
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  const hits: ProductAvailabilityRow[][] = [];
  for (const g of groups.values()) {
    const nameTokens = g.flatMap((r) => [...tokensOf(r.productName ?? ''), ...tokensOf(r.speciesLabel ?? '')]).filter((t) => t.length >= 2);
    const nameForms = nameTokens.map(candidateForms);
    if (userForms.some((u) => nameForms.some((n) => intersects(u, n)))) hits.push(g);
  }
  if (hits.length === 0) return { kind: 'none' };
  if (hits.length === 1) return { kind: 'one', name: cleanLabel(hits[0][0].productName) || 'ללא שם', rows: hits[0] };
  return { kind: 'many', names: productNames(hits.flat()) };
}

/** Distinct real product names for a clarification question, at most a few. */
export function productNames(rows: ProductAvailabilityRow[]): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const r of rows) {
    const n = cleanLabel(r?.productName) || 'ללא שם';
    const k = keyOf(r);
    if (seen.has(k)) continue;
    seen.add(k);
    names.push(n);
  }
  return names.slice(0, MAX_NAMES_SHOWN);
}

export const clarifyMany = (names: string[]) => `יותר ממוצר אחד מתאים: ${names.join(', ')}. לאיזה מהם התכוונת?`;
export const clarifyNeeds = (names: string[]) => (names.length ? `לאיזה מוצר התכוונת? אפשר לכתוב את שמו, למשל: ${names.join(', ')}.` : 'לאיזה מוצר התכוונת? אפשר לכתוב את שמו.');
export const noProduct = (query: string) => `לא מצאתי מוצר שמתאים ל"${cleanLabel(query)}" בעונת הבדיקה.`;

/** The product the last answer showed, looked up by id among this user's rows of the season. Missing means "no focus". */
export function resolveById(rows: ProductAvailabilityRow[], productId: number | null): ProductResolution {
  if (productId === null) return { kind: 'none' };
  const mine = rows.filter((r) => r && r.productId === productId);
  return mine.length > 0 ? { kind: 'one', name: cleanLabel(mine[0].productName) || 'ללא שם', rows: mine } : { kind: 'none' };
}

/**
 * Checks the parts the model returned against the user's latest message. A product the user is said to have written must consist of
 * words that are whole words of that message (same word, or with a Hebrew prefix or plural ending), in any order, so a longer sentence
 * or another wording does not matter. Parts are kept in the model's order. Only identical parts (same kind, fields, product source and
 * words) are merged; parts that differ in fields or product are never dropped.
 */
export function checkParts(parts: ComposePart[], latestUserMessage: string): { parts: ComposePart[] } | { reason: string } {
  const messageForms = tokensOf(latestUserMessage).map(candidateForms);
  for (const p of parts) {
    if (p.source !== 'message') continue;
    const words = tokensOf(p.productQuery);
    if (words.length === 0) return { reason: 'product_words_empty' };
    for (const w of words) {
      const forms = candidateForms(w);
      if (!messageForms.some((m) => intersects(forms, m))) return { reason: 'product_word_not_in_latest_message' };
    }
  }
  const key = (p: ComposePart) => `${p.kind}|${[...p.refs].sort().join(',')}|${p.source}|${normalizeText(p.productQuery)}`;
  const out: ComposePart[] = [];
  for (const p of parts) if (!out.some((o) => key(o) === key(p))) out.push(p);
  return { parts: out };
}
