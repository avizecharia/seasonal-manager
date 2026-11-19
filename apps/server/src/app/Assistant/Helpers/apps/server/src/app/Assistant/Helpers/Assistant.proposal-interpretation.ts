import type { ChatOrderProposal } from "@seasonal-manager/shared-types";
import {
  applyProposalMessage,
  packLabel,
  proposalPreview,
  ProposalCatalog,
  ProposalContext,
} from "./Assistant.order-proposal";

/** Untrusted interpretation contains mentions, never database identifiers, prices or a save operation. */
export type ProposalChange =
  | { kind: "season"; name: string }
  | { kind: "customer"; name: string }
  | {
      kind: "add" | "update" | "remove";
      product: string;
      supplier?: string;
      grade?: string;
      unitsPerCarton?: number;
      cartons?: number;
    }
  | { kind: "cancel" }
  | { kind: "clarify" };
export interface ProposalInterpretation {
  changes: ProposalChange[];
}
export interface ProposalInterpretInput {
  text: string;
  context: ProposalContext;
  state: ChatOrderProposal;
  catalog: ProposalCatalog;
}
export interface ProposalInterpreter {
  /** Must refuse unless its separately authorized scope is active. No provider is registered by default. */
  enabled(context: ProposalContext): boolean;
  interpret(input: ProposalInterpretInput): Promise<unknown>;
}
export const PROPOSAL_INTERPRETER = Symbol("PROPOSAL_INTERPRETER");
const object = (x: unknown): x is Record<string, unknown> =>
  !!x && typeof x === "object" && !Array.isArray(x);
const exact = (
  x: Record<string, unknown>,
  required: string[],
  optional: string[] = [],
) =>
  required.every((k) => Object.prototype.hasOwnProperty.call(x, k)) &&
  Object.keys(x).every((k) => [...required, ...optional].includes(k));
const name = (v: unknown): v is string =>
  typeof v === "string" &&
  v.trim() === v &&
  v.length > 0 &&
  v.length <= 160 &&
  !/[\x00-\x1f\x7f\[\]{}]/u.test(v);
export function parseProposalInterpretation(
  raw: unknown,
): ProposalInterpretation | null {
  if (
    !object(raw) ||
    !exact(raw, ["changes"]) ||
    !Array.isArray(raw.changes) ||
    raw.changes.length < 1 ||
    raw.changes.length > 12
  )
    return null;
  for (const c of raw.changes) {
    if (!object(c)) return null;
    if (c.kind === "cancel" || c.kind === "clarify") {
      if (!exact(c, ["kind"]) || raw.changes.length !== 1) return null;
    } else if (c.kind === "season" || c.kind === "customer") {
      if (!exact(c, ["kind", "name"]) || !name(c.name)) return null;
    } else if (c.kind === "add" || c.kind === "update" || c.kind === "remove") {
      if (
        !exact(
          c,
          c.kind === "remove"
            ? ["kind", "product"]
            : ["kind", "product", "cartons"],
          ["supplier", "grade", "unitsPerCarton"],
        ) ||
        !name(c.product)
      )
        return null;
      for (const k of ["supplier", "grade"])
        if (Object.prototype.hasOwnProperty.call(c, k) && !name(c[k]))
          return null;
      if (
        Object.prototype.hasOwnProperty.call(c, "unitsPerCarton") &&
        (!Number.isSafeInteger(c.unitsPerCarton) ||
          (c.unitsPerCarton as number) < 1)
      )
        return null;
      if (
        c.kind !== "remove" &&
        (!Number.isSafeInteger(c.cartons) ||
          (c.cartons as number) < 1 ||
          (c.cartons as number) > 10000)
      )
        return null;
    } else return null;
  }
  return raw as unknown as ProposalInterpretation;
}
const words = (text: string) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu) ?? [];
/** Conservative mention evidence, not fuzzy catalog matching. A Hebrew definite article is allowed. */
const mentions = (text: string, label: string) => {
  const source = words(text),
    target = words(label);
  return (
    target.length > 0 &&
    source.some((_, i) =>
      target.every((w, j) => {
        const token = source[i + j];
        return (
          token === w ||
          token === "ה" + w ||
          (j === 0 &&
            !!token &&
            /[בלכמשו]/u.test(token[0]) &&
            (token.slice(1) === w || token.slice(1) === "ה" + w))
        );
      }),
    )
  );
};
const quantityWords: Record<string, number> = {
  אחד: 1,
  אחת: 1,
  שני: 2,
  שניים: 2,
  שתי: 2,
  שתיים: 2,
  שלושה: 3,
  שלוש: 3,
  ארבעה: 4,
  ארבע: 4,
  חמישה: 5,
  חמש: 5,
  שישה: 6,
  שש: 6,
  שבעה: 7,
  שבע: 7,
  שמונה: 8,
  תשעה: 9,
  תשע: 9,
  עשרה: 10,
  עשר: 10,
};
/** Candidate numbers must have direct evidence. Multiple different quantities need a narrower follow-up for now. */
function quantities(text: string) {
  const withoutYears = text.replace(/\b20\d\d\b/gu, "");
  return new Set(
    words(withoutYears).flatMap((w) =>
      /^\d+$/u.test(w)
        ? [Number(w)]
        : quantityWords[w] === undefined
          ? []
          : [quantityWords[w]],
    ),
  );
}
/** Applies all interpreted edits atomically to the chat proposal only. Existing business confirmation is untouched. */
export function applyProposalInterpretation(
  s: ChatOrderProposal,
  raw: unknown,
  ctx: ProposalContext,
  catalog: ProposalCatalog,
  text: string,
) {
  proposalPreview(s, ctx, catalog); // authentic scope and state shape, not model input
  const ask = (message: string) => ({
    state: {
      ...s,
      revision: s.revision + 1,
      pending: { slot: "request" as const, text: message },
    },
    reply: message,
  });
  const parsed = parseProposalInterpretation(raw);
  if (!parsed)
    return ask("לא הצלחנו לפענח את הבקשה בבטחה. לא שונו פרטי ההצעה.");
  if (text.length > 800 || /[\x00-\x1f\x7f]/u.test(text))
    return ask("הבקשה אינה תקינה. לא שונו פרטי ההצעה.");
  if (/^(כן|שמור|אשר|שמור הזמנה)$/u.test(text.trim()))
    return applyProposalMessage(s, text, s.revision, ctx, catalog);
  const explicit = catalog.seasons.filter(
    (x) => x.ownerId === ctx.ownerId && text.includes(x.name),
  );
  const seasonChanges = parsed.changes.filter(
    (c): c is Extract<ProposalChange, { kind: "season" }> =>
      c.kind === "season",
  );
  if (
    explicit.length > 1 ||
    seasonChanges.length > 1 ||
    (explicit.length === 1 &&
      seasonChanges.some((c) => c.name !== explicit[0].name))
  )
    return ask("איזו עונה לבחור? לא שונו פרטי ההצעה.");
  if (parsed.changes.filter((c) => c.kind === "customer").length > 1)
    return ask("איזה לקוח לבחור? לא שונו פרטי ההצעה.");
  const lineChanges = parsed.changes.filter(
    (c) => c.kind === "add" || c.kind === "update" || c.kind === "remove",
  );
  if (lineChanges.length > 1)
    return ask("נא לבקש שינוי פריט אחד בכל הודעה. לא שונו פרטי ההצעה.");
  const numbers = quantities(text);
  if (
    lineChanges.length &&
    /יחיד(?:ה|ות)/u.test(text) &&
    !/קרטו(?:ן|נים)/u.test(text)
  )
    return ask("הכמות נדרשת בקרטונים שלמים, לא ביחידות. לא שונו פרטי ההצעה.");
  for (const c of parsed.changes) {
    if (
      (c.kind === "season" || c.kind === "customer") &&
      !mentions(text, c.name)
    )
      return ask("יש לציין במפורש את שם העונה או הלקוח. לא שונו פרטי ההצעה.");
    if (
      c.kind === "cancel" &&
      !/^(בטל|ביטול)\s+(את\s+)?(ההצעה|הצעה)[.!?]?$/u.test(text.trim())
    )
      return ask("האם לבטל את ההצעה? לא שונו פרטי ההצעה.");
    if (c.kind === "add" || c.kind === "update" || c.kind === "remove") {
      const contextual =
        c.kind !== "add" && s.lines.length === 1
          ? catalog.packs.find(
              (p) =>
                p.ownerId === ctx.ownerId &&
                p.id === s.lines[0].packId &&
                p.seasonId === s.seasonId,
            )
          : undefined;
      if (!mentions(text, c.product) && contextual?.product !== c.product)
        return ask("לא נמצא בבקשה שם מוצר חד משמעי. לא שונו פרטי ההצעה.");
      for (const key of ["supplier", "grade"] as const)
        if (
          c[key] !== undefined &&
          !mentions(text, c[key]!) &&
          contextual?.[key] !== c[key]
        )
          return ask("פרטי האריזה לא נאמרו בבקשה. לא שונו פרטי ההצעה.");
      if (
        c.unitsPerCarton !== undefined &&
        !numbers.has(c.unitsPerCarton) &&
        contextual?.unitsPerCarton !== c.unitsPerCarton
      )
        return ask("גודל האריזה לא נאמר בבקשה. לא שונו פרטי ההצעה.");
      if (
        c.kind !== "remove" &&
        (/(?:^|[^\p{L}\p{N}])[-−]\s*\d/u.test(text) ||
          numbers.size !== 1 ||
          !numbers.has(c.cartons!))
      )
        return ask("כמה קרטונים לבקש? לא שונו פרטי ההצעה.");
    }
  }
  let next = {
    ...s,
    lines: s.lines.map((l) => ({ ...l })),
    provenance: { ...s.provenance },
    pending: null,
  } as ChatOrderProposal;
  const changes = [...parsed.changes];
  if (explicit.length === 1 && seasonChanges.length === 0)
    changes.unshift({ kind: "season", name: explicit[0].name });
  // Resolve a named season/customer before product edits even when mentioned later in the sentence.
  changes.sort(
    (a, b) =>
      (a.kind === "season" ? 0 : a.kind === "customer" ? 1 : 2) -
      (b.kind === "season" ? 0 : b.kind === "customer" ? 1 : 2),
  );
  for (const c of changes) {
    if (c.kind === "clarify")
      return ask("מה תרצה להוסיף או לתקן בהצעה? לא שונו פרטי ההצעה.");
    let command: string;
    if (c.kind === "cancel") command = "בטל הצעה";
    else if (c.kind === "season") command = "עונה " + c.name;
    else if (c.kind === "customer") command = "לקוח " + c.name;
    else {
      const packs = catalog.packs.filter(
        (p) =>
          p.ownerId === ctx.ownerId &&
          p.seasonId === next.seasonId &&
          p.product === c.product &&
          (c.supplier === undefined || p.supplier === c.supplier) &&
          (c.grade === undefined || p.grade === c.grade) &&
          (c.unitsPerCarton === undefined ||
            p.unitsPerCarton === c.unitsPerCarton),
      );
      if (packs.length !== 1)
        return ask(
          "יש לציין מוצר, ספק, דרגה וגודל אריזה ייחודיים. לא שונו פרטי ההצעה.",
        );
      const p = packs[0];
      if (c.kind === "remove") {
        if (next.cancelled || !next.lines.some((l) => l.packId === p.id))
          return ask("הפריט אינו בהצעה פעילה. לא שונו פרטי ההצעה.");
        next = {
          ...next,
          lines: next.lines.filter((l) => l.packId !== p.id),
          provenance: { ...next.provenance, lines: "message" },
        };
        continue;
      }
      command = `${c.kind === "add" ? "הוסף" : "עדכן"} ${c.cartons} קרטונים של ${packLabel(p)}`;
    }
    const result = applyProposalMessage(
      next,
      command,
      next.revision,
      ctx,
      catalog,
    );
    if (result.state.pending) return ask(result.reply);
    next = result.state;
  }
  next = { ...next, revision: s.revision + 1 };
  return {
    state: next,
    reply: next.cancelled
      ? "ההצעה בוטלה. לא נשמרה הזמנה."
      : "ההצעה עודכנה בלבד. בדוק את הפרטים לפני אישור שמירה נפרד.",
  };
           }
