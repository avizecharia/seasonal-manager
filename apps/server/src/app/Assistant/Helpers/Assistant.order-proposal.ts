import type {
  ChatOrderProposal,
  OrderProposalPreview,
} from "@seasonal-manager/shared-types";

/** Pure local prototype. No service, DAL, model, network or persistence dependency. */
export interface ProposalCatalog {
  seasons: { id: number; ownerId: number; name: string }[];
  customers: { id: number; ownerId: number; name: string }[];
  packs: {
    id: number;
    ownerId: number;
    seasonId: number;
    productId: number;
    product: string;
    supplier: string;
    grade: string;
    unitsPerCarton: number;
    unitPrice: number;
    availableCartons: number;
  }[];
}
export interface ProposalContext {
  ownerId: number;
  conversationId: number;
  draftId: string;
  currentSeasonId?: number;
}
const clean = (s: string) => s.normalize("NFC").trim().replace(/\s+/g, " ");
const money = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const packLabel = (p: ProposalCatalog["packs"][number]) =>
  `${p.product} | ${p.supplier} | ${p.grade} | ${p.unitsPerCarton} יחידות`;
export function newProposal(ctx: ProposalContext): ChatOrderProposal {
  return {
    version: 1,
    id: ctx.draftId,
    ownerId: ctx.ownerId,
    conversationId: ctx.conversationId,
    revision: 0,
    seasonId: null,
    customerId: null,
    lines: [],
    pending: null,
    cancelled: false,
    provenance: { season: null, customer: null, lines: null },
  };
}
const record = (x: unknown): x is Record<string, unknown> =>
  !!x && typeof x === "object" && !Array.isArray(x);
const keys = (x: object, names: string[]) =>
  Object.keys(x).sort().join(",") === names.sort().join(",");
const positiveId = (x: unknown) => Number.isSafeInteger(x) && (x as number) > 0;
/** State is server-owned in the eventual adapter. Shape checks do not authenticate a client snapshot. */
const bound = (s: ChatOrderProposal, ctx: ProposalContext): boolean => {
  if (
    !record(s) ||
    !keys(s, [
      "version",
      "id",
      "ownerId",
      "conversationId",
      "revision",
      "seasonId",
      "customerId",
      "lines",
      "pending",
      "cancelled",
      "provenance",
    ])
  )
    return false;
  if (
    s.version !== 1 ||
    s.id !== ctx.draftId ||
    typeof s.id !== "string" ||
    !s.id.length ||
    s.id.length > 100 ||
    s.ownerId !== ctx.ownerId ||
    s.conversationId !== ctx.conversationId ||
    !positiveId(s.ownerId) ||
    !positiveId(s.conversationId) ||
    !Number.isSafeInteger(s.revision) ||
    s.revision < 0 ||
    s.revision >= 10000 ||
    typeof s.cancelled !== "boolean"
  )
    return false;
  if (
    (s.seasonId !== null && !positiveId(s.seasonId)) ||
    (s.customerId !== null && !positiveId(s.customerId))
  )
    return false;
  if (
    !Array.isArray(s.lines) ||
    s.lines.length > 100 ||
    !s.lines.every(
      (l) =>
        record(l) &&
        keys(l, ["packId", "cartons"]) &&
        positiveId(l.packId) &&
        positiveId(l.cartons) &&
        l.cartons <= 10000,
    )
  )
    return false;
  if (
    !record(s.provenance) ||
    !keys(s.provenance, ["season", "customer", "lines"]) ||
    !Object.values(s.provenance).every((v) => v === null || v === "message")
  )
    return false;
  return (
    s.pending === null ||
    (record(s.pending) &&
      keys(s.pending, ["slot", "text"]) &&
      ["season", "customer", "lines", "request"].includes(s.pending.slot) &&
      typeof s.pending.text === "string" &&
      s.pending.text.length <= 800)
  );
};
export function proposalPreview(
  s: ChatOrderProposal,
  ctx: ProposalContext,
  catalog: ProposalCatalog,
): OrderProposalPreview {
  if (!bound(s, ctx)) throw new Error("proposal scope mismatch");
  const issues: string[] = [];
  const season = catalog.seasons.find(
    (x) => x.id === s.seasonId && x.ownerId === ctx.ownerId,
  );
  const customer = catalog.customers.find(
    (x) => x.id === s.customerId && x.ownerId === ctx.ownerId,
  );
  if (!season) issues.push("יש לציין עונה קיימת בשם מלא.");
  if (!customer) issues.push("יש לציין לקוח קיים בשם מלא.");
  if (!s.lines.length) issues.push("יש להוסיף מוצר וכמות קרטונים.");
  if (s.pending) issues.push(s.pending.text);
  const seen = new Set<number>();
  const lines: OrderProposalPreview["lines"] = [];
  for (const line of s.lines) {
    const p = catalog.packs.find(
      (p) =>
        p.id === line.packId &&
        p.ownerId === ctx.ownerId &&
        p.seasonId === s.seasonId,
    );
    if (!p) {
      issues.push("פריט אינו זמין בעונה שנבחרה.");
      continue;
    }
    if (seen.has(p.productId)) issues.push("אותו מוצר מופיע יותר מפעם אחת.");
    seen.add(p.productId);
    const price = p.unitPrice;
    if (
      !Number.isSafeInteger(line.cartons) ||
      line.cartons < 1 ||
      line.cartons > 10000 ||
      !Number.isSafeInteger(p.unitsPerCarton) ||
      p.unitsPerCarton < 1 ||
      !Number.isSafeInteger(p.availableCartons) ||
      p.availableCartons < line.cartons ||
      !Number.isFinite(price) ||
      price < 0 ||
      price > 1000000
    ) {
      issues.push(`כמות, מחיר או זמינות אינם תקינים: ${p.product}`);
      continue;
    }
    const units = line.cartons * p.unitsPerCarton;
    const total = money(units * price);
    if (
      !Number.isSafeInteger(units) ||
      !Number.isSafeInteger(Math.round(total * 100))
    ) {
      issues.push("הסכום גדול מדי.");
      continue;
    }
    lines.push({
      product: p.product,
      supplier: p.supplier,
      grade: p.grade,
      cartons: line.cartons,
      unitsPerCarton: p.unitsPerCarton,
      units,
      unitPrice: price,
      total,
      availableCartons: p.availableCartons,
    });
  }
  if (s.cancelled) issues.push("ההצעה בוטלה. לא נשמרה הזמנה.");
  return {
    revision: s.revision,
    season: season?.name ?? null,
    customer: customer?.name ?? null,
    lines,
    issues: [...new Set(issues)],
    total: issues.length
      ? null
      : money(lines.reduce((sum, l) => sum + l.total, 0)),
    cancelled: s.cancelled,
  };
}
export function applyProposalMessage(
  s: ChatOrderProposal,
  text: string,
  expectedRevision: number,
  ctx: ProposalContext,
  catalog: ProposalCatalog,
): { state: ChatOrderProposal; reply: string } {
  if (!bound(s, ctx)) throw new Error("proposal scope mismatch");
  if (s.revision !== expectedRevision)
    return { state: s, reply: "ההצעה השתנתה. יש לרענן לפני תיקון נוסף." };
  const n = clean(text);
  const next: ChatOrderProposal = {
    ...s,
    lines: s.lines.map((l) => ({ ...l })),
    revision: s.revision + 1,
    provenance: { ...s.provenance },
  };
  const result = (reply: string) => ({ state: next, reply });
  const ask = (
    reply: string,
    slot: NonNullable<ChatOrderProposal["pending"]>["slot"] = "request",
  ) => {
    next.pending = { slot, text: reply };
    return result(reply);
  };
  const resolved = (slot: "season" | "customer" | "lines") => {
    next.provenance[slot] = "message";
    if (next.pending?.slot === slot) next.pending = null;
  };
  if (
    !n ||
    text.length > 800 ||
    [...text].some(
      (char) =>
        char.charCodeAt(0) < 32 ||
        char.charCodeAt(0) === 127 ||
        "[]{}".includes(char),
    )
  )
    return ask("הניסוח אינו נתמך. לא שונתה ההזמנה.");
  if (/^(כן|שמור|אשר|שמור הזמנה)$/u.test(n))
    return result(
      "זו הצעה בלבד. בשלב הזה אי אפשר לשמור או להפעיל הזמנה. לא נשמר דבר במערכת ההזמנות.",
    );
  if (/^(תודה|תודה רבה)$/u.test(n))
    return result("בשמחה. ההצעה עדיין לא שמורה, ופרטים חסרים נשארו פתוחים.");
  if (n === "בטל הצעה") {
    next.cancelled = true;
    next.pending = null;
    return result("ההצעה בוטלה. לא נשמרה הזמנה ולא שוריין מלאי.");
  }
  if (n === "הכן הצעה")
    return {
      state: { ...newProposal(ctx), revision: s.revision + 1 },
      reply: "נכין הצעה בלבד. ציין עונה ולקוח קיימים, ומוצרים בקרטונים שלמים.",
    };
  if (s.cancelled) return ask("ההצעה בוטלה. כדי להתחיל מחדש כתוב: הכן הצעה.");
  if (/^(?:אל|לא|בלי)\s/u.test(n))
    return ask("לא בוצע שינוי. יש לציין במפורש מה לתקן בהצעה.");
  if (n.startsWith("עונה ")) {
    const found = catalog.seasons.filter(
      (x) => x.ownerId === ctx.ownerId && x.name === n.slice(5),
    );
    if (found.length !== 1)
      return ask("לא נמצאה עונה יחידה בשם הזה. ציין שם עונה מלא.", "season");
    if (s.seasonId !== found[0].id && s.lines.length)
      return ask(
        "בהצעה כבר יש מוצרים מעונה אחרת. התחל הצעה חדשה לפני החלפת עונה.",
        "season",
      );
    next.seasonId = found[0].id;
    resolved("season");
    return result("העונה עודכנה בהצעה בלבד.");
  }
  if (n.startsWith("לקוח ")) {
    const found = catalog.customers.filter(
      (x) => x.ownerId === ctx.ownerId && x.name === n.slice(5),
    );
    if (found.length !== 1)
      return ask(
        "לא נמצא לקוח יחיד בשם הזה. אין יצירת לקוח בשלב הזה.",
        "customer",
      );
    next.customerId = found[0].id;
    resolved("customer");
    return result("הלקוח עודכן בהצעה בלבד.");
  }
  const m = /^(הוסף|עדכן) (\d+(?:\.\d+)?) קרטונים של (.+)$/u.exec(n);
  if (m) {
    if (!s.seasonId)
      return ask("באיזו עונה להכין את ההצעה? ציין שם מלא.", "lines");
    const qty = Number(m[2]);
    if (!Number.isSafeInteger(qty) || qty < 1 || qty > 10000)
      return ask(
        "הכמות חייבת להיות מספר קרטונים שלם וחיובי, עד 10000.",
        "lines",
      );
    const packs = catalog.packs.filter(
      (p) =>
        p.ownerId === ctx.ownerId &&
        p.seasonId === s.seasonId &&
        (p.product === m[3] || packLabel(p) === m[3]),
    );
    if (packs.length !== 1)
      return ask(
        "יש לציין מוצר, ספק, דרגה וגודל אריזה ייחודיים. אין בחירה או המרה אוטומטית.",
        "lines",
      );
    const p = packs[0];
    if (qty > p.availableCartons)
      return ask(
        `בדגימה הנוכחית זמינים רק ${p.availableCartons} קרטונים. מלאי אינו משוריין.`,
        "lines",
      );
    const i = next.lines.findIndex((l) =>
      catalog.packs.some(
        (p2) => p2.id === l.packId && p2.productId === p.productId,
      ),
    );
    if (i >= 0 && m[1] === "הוסף")
      return ask(
        "המוצר כבר בהצעה. כתוב עדכן וכמות כוללת במקום להוסיף שורה כפולה.",
        "lines",
      );
    if (i >= 0 && next.lines[i].packId !== p.id)
      return ask(
        "אין להחליף גודל אריזה או מחיר של מוצר קיים בניחוש. התחל הצעה חדשה.",
        "lines",
      );
    if (i < 0 && m[1] === "עדכן")
      return ask("המוצר אינו בהצעה. כדי להוסיף אותו כתוב הוסף.", "lines");
    const line = { packId: p.id, cartons: qty };
    if (i < 0) next.lines.push(line);
    else next.lines[i] = line;
    resolved("lines");
    return result(
      "כמות הקרטונים עודכנה בהצעה בלבד. המחיר מוצג ליחידה, לא לקרטון.",
    );
  }
  if (n === "בדוק הצעה") {
    return result("הנתונים נבדקו מול דגימת הדמה הנוכחית. מלאי אינו משוריין.");
  }
  return ask(
    "הניסוח עדיין אינו נתמך באב־הטיפוס. אין המרה מיחידות לקרטונים ואין שמירה.",
    /^(הוסף|עדכן) /u.test(n) ? "lines" : "request",
  );
}
