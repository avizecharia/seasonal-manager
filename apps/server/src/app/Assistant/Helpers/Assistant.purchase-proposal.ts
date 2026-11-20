/**
 * Purchase chat-proposal: pure contract/reducer on the shared proposal core.
 * Review-only staging: this module never saves, never calls a service/DAL/model,
 * and never computes money beyond mirroring the canonical price contract for
 * display (lineAmount = boxCount * COALESCE(boxPriceCents, round(itemsPerBox *
 * unitCost * 100)), exact integer cents on the per-box basis). Canonical
 * persistence-time money stays in the money owner's module.
 * Line/cap validators are extracted from the existing createPurchaseSchema and
 * purchaseLineSchema - no parallel rules.
 */
import Joi from "joi";
import {
  GoodsType,
  MAX_BOXES_PER_LINE,
  MAX_BOX_PRICE,
  MAX_ITEMS_PER_BOX,
  MAX_LINES,
  createPurchaseSchema,
  purchaseLineSchema,
  purchaseLineTotalAgorot,
  type ChatPurchaseProposal,
} from "@seasonal-manager/shared-types";
import type {
  ProposalContext,
  PurchaseNewSupplierRef,
  PurchaseProductCatalogRow,
  PurchaseProposalLine,
  PurchaseProposalPreview,
  PurchaseProposalPreviewLine,
  PurchaseSeasonCatalogRow,
  PurchaseSupplierCatalogRow,
} from "@seasonal-manager/shared-types";
import {
  canonical,
  clean,
  literalMention,
  positiveId,
  valid,
} from "./Assistant.proposal-fields";

export interface PurchaseProposalCatalog {
  seasons: readonly PurchaseSeasonCatalogRow[];
  suppliers: readonly PurchaseSupplierCatalogRow[];
  products: readonly PurchaseProductCatalogRow[];
}
export interface PurchaseProposalResult {
  state: ChatPurchaseProposal;
  preview: PurchaseProposalPreview;
  outcome: "updated" | "unchanged" | "clarify" | "rejected" | "cancelled";
  reply: string;
}

const id = Joi.number()
  .integer()
  .positive()
  .max(Number.MAX_SAFE_INTEGER)
  .required();
// createPurchaseSchema.extract('consignmentPercent') carries a when('type')
// conditional that cannot validate standalone, so the proposal layer validates
// only its bounds here; the conditional itself (required for consignment,
// forbidden otherwise) is enforced as preview issues and again by
// createPurchaseSchema at commit time.
const percentSchema = Joi.number().greater(0).max(100);
// Per-line validators extracted from the existing purchaseLineSchema.
const boxCountSchema = purchaseLineSchema.extract("boxCount");
const itemsPerBoxSchema = purchaseLineSchema.extract("itemsPerBox");
const unitCostSchema = purchaseLineSchema.extract("unitCost");
// Exact per-box basis from the canonical price contract (integer agorot; the
// schema bounds are shekels, so the agorot cap is MAX_BOX_PRICE x 100).
const boxPriceCentsSchema = Joi.number()
  .integer()
  .min(1)
  .max(MAX_BOX_PRICE * 100);
const goodsTypeSchema = createPurchaseSchema.extract("type");

const lineSchema = Joi.object<PurchaseProposalLine>({
  productId: id,
  boxCount: boxCountSchema.required(),
  itemsPerBox: itemsPerBoxSchema.required(),
  unitCost: unitCostSchema.allow(null).required(),
  boxPriceCents: boxPriceCentsSchema.allow(null).required(),
}).unknown(false);

const newSupplierSchema = Joi.object<PurchaseNewSupplierRef>({
  name: Joi.string().min(2).max(100).required(),
  phone: Joi.string().min(7).max(20),
  email: Joi.string().max(200),
}).unknown(false);

const stateSchema = Joi.object({
  version: Joi.valid(1).required(),
  id: Joi.string().min(1).max(100).required(),
  ownerId: id,
  conversationId: id,
  revision: Joi.number().integer().min(0).max(9999).required(),
  seasonId: id.allow(null).required(),
  supplierId: id.allow(null).required(),
  newSupplier: newSupplierSchema.allow(null).required(),
  type: goodsTypeSchema.allow(null).required(),
  consignmentPercent: percentSchema.allow(null).required(),
  lines: Joi.array().items(lineSchema).max(MAX_LINES).required(),
  pending: Joi.object({
    slot: Joi.valid("season", "supplier", "type", "lines", "request").required(),
    text: Joi.string().max(800).required(),
  })
    .unknown(false)
    .allow(null)
    .required(),
  cancelled: Joi.boolean().required(),
})
  .unknown(false)
  .required();

const contextSchema = Joi.object({
  ownerId: id,
  conversationId: id,
  draftId: Joi.string().min(1).max(100).required(),
  currentSeasonId: id.optional(),
})
  .unknown(false)
  .required();

const catalogSchema = Joi.object({
  seasons: Joi.array()
    .max(100)
    .items(Joi.object({ id, ownerId: id, name: Joi.string().max(200).required() }).unknown(false))
    .required(),
  suppliers: Joi.array()
    .max(1000)
    .items(
      Joi.object({ id, ownerId: id, name: Joi.string().max(100).required(), archived: Joi.boolean().required() }).unknown(false),
    )
    .required(),
  products: Joi.array()
    .max(5000)
    .items(
      Joi.object({ id, ownerId: id, name: Joi.string().max(100).required(), archived: Joi.boolean().required() }).unknown(false),
    )
    .required(),
})
  .unknown(false)
  .required();

/** Strict decoder for untrusted interpreter output. Names, not ids, so the pure
 * layer resolves them against the owner's catalog and an invented id cannot land. */
const lineInputSchema = Joi.object({
  product: Joi.string().min(1).max(100).required(),
  boxCount: boxCountSchema.required(),
  itemsPerBox: itemsPerBoxSchema.required(),
  unitCost: unitCostSchema.optional(),
  boxPriceCents: boxPriceCentsSchema.optional(),
}).unknown(false);

export const purchaseInterpretationSchema = Joi.alternatives()
  .try(
    Joi.object({
      kind: Joi.valid("update").required(),
      season: Joi.string().min(1).max(200),
      supplier: Joi.string().min(1).max(100),
      newSupplier: newSupplierSchema,
      clearNewSupplier: Joi.valid(true),
      type: goodsTypeSchema.optional(),
      consignmentPercent: percentSchema.allow(null),
      setLines: Joi.array().items(lineInputSchema).min(0).max(MAX_LINES),
      addLines: Joi.array().items(lineInputSchema).min(1).max(MAX_LINES),
      removeProducts: Joi.array().items(Joi.string().min(1).max(100)).min(1).max(MAX_LINES),
    })
      .unknown(false)
      .min(2),
    Joi.object({ kind: Joi.valid("clarify", "cancel").required() }).unknown(false),
  )
  .required();

const CANCEL_TESTS = [
  /^(?:בטל|בטל את ההצעה|בטל את הרכישה|בטל את הרכישה החדשה)[.!?]?$/u,
];

export const assertPurchaseBound = (
  state: ChatPurchaseProposal,
  ctx: ProposalContext,
): void => {
  if (
    state.ownerId !== ctx.ownerId ||
    state.conversationId !== ctx.conversationId ||
    state.id !== ctx.draftId
  )
    throw new Error("invalid_purchase_proposal_scope_or_state");
  const ctxErr = contextSchema.validate(ctx, { convert: false }).error;
  const stateErr = stateSchema.validate(state, { convert: false }).error;
  if (ctxErr || stateErr)
    throw new Error(
      `invalid_purchase_proposal_scope_or_state: ${(ctxErr ?? stateErr)?.message}`,
    );
};

export function newPurchaseProposal(ctx: ProposalContext): ChatPurchaseProposal {
  const state: ChatPurchaseProposal = {
    version: 1,
    id: ctx.draftId,
    ownerId: ctx.ownerId,
    conversationId: ctx.conversationId,
    revision: 0,
    seasonId: ctx.currentSeasonId ?? null,
    supplierId: null,
    newSupplier: null,
    type: null,
    consignmentPercent: null,
    lines: [],
    pending: null,
    cancelled: false,
  };
  assertPurchaseBound(state, ctx);
  return state;
}

/** Line amount in exact integer agorot, delegated to the canonical money
 * helper (never a local re-derivation). Returns null when a regular line has
 * no cost basis yet. */
/** Prices users state are exact to the agora: more than two decimals is an
 * input error to reject, never a value to round silently. */
export const exactToAgora = (n: number): boolean =>
  Number.isFinite(n) && Math.abs(n * 100 - Math.round(n * 100)) <= 1e-6;

export const purchaseLineAmountCents = (
  line: Pick<PurchaseProposalLine, "boxCount" | "itemsPerBox" | "unitCost" | "boxPriceCents">,
): number | null => {
  if (line.boxPriceCents == null && line.unitCost == null) return null;
  return purchaseLineTotalAgorot({
    boxCount: line.boxCount,
    itemCount: line.itemsPerBox,
    unitCost: line.unitCost,
    boxPriceCents: line.boxPriceCents,
  });
};

const resolveOne = <T extends { id: number; ownerId: number; name: string; archived?: boolean }>(
  rows: readonly T[],
  ownerId: number,
  name: string,
): { row?: T; ambiguous?: boolean } => {
  const matches = rows.filter(
    (r) => r.ownerId === ownerId && !r.archived && canonical(r.name) === canonical(name),
  );
  if (matches.length > 1) return { ambiguous: true };
  return { row: matches[0] };
};

export function purchaseProposalPreview(
  state: ChatPurchaseProposal,
  ctx: ProposalContext,
  catalog: PurchaseProposalCatalog,
): PurchaseProposalPreview {
  assertPurchaseBound(state, ctx);
  if (!valid(catalogSchema, catalog)) throw new Error("invalid_purchase_catalog");
  const own = <T extends { ownerId: number }>(rows: readonly T[]) =>
    rows.filter((r) => r.ownerId === ctx.ownerId);
  const season = own(catalog.seasons).find((s) => s.id === state.seasonId) ?? null;
  const supplier = own(catalog.suppliers).find((s) => s.id === state.supplierId) ?? null;
  const issues: string[] = [];
  if (state.cancelled) issues.push("ההצעה בוטלה");
  if (!season) issues.push("חובה לבחור עונה");
  if (!supplier && !state.newSupplier) issues.push("חובה לבחור ספק");
  if (supplier && state.newSupplier) issues.push("יש לבחור ספק קיים או ספק חדש, לא שניהם");
  if (!state.type) issues.push("חובה לבחור סוג רכישה");
  if (state.type === GoodsType.Consignment) {
    if (state.consignmentPercent == null) issues.push("חובה לציין אחוז קונסיגנציה");
  } else if (state.consignmentPercent != null) {
    issues.push("אחוז קונסיגנציה רלוונטי רק לרכישת קונסיגנציה");
  }
  if (state.lines.length === 0) issues.push("חובה להוסיף לפחות שורה אחת");
  if (state.lines.length > MAX_LINES) issues.push(`יותר מדי שורות (מקסימום ${MAX_LINES})`);
  const seen = new Set<number>();
  const lines: PurchaseProposalPreviewLine[] = state.lines.map((line, i) => {
    const product = own(catalog.products).find((p) => p.id === line.productId) ?? null;
    if (!product) issues.push(`שורה ${i + 1}: המוצר לא נמצא`);
    else if (product.archived) issues.push(`שורה ${i + 1}: המוצר בארכיון`);
    if (seen.has(line.productId)) issues.push(`שורה ${i + 1}: המוצר כבר מופיע ברכישה`);
    seen.add(line.productId);
    const hasUnit = line.unitCost != null;
    const hasBox = line.boxPriceCents != null;
    // Same business rules as createPurchaseSchema.custom, per basis.
    if (hasUnit && hasBox)
      issues.push(`שורה ${i + 1}: יש לציין מחיר ליחידה או מחיר לקרטון, לא שניהם`);
    else if (state.type === GoodsType.Regular && !hasUnit && !hasBox)
      issues.push(`שורה ${i + 1}: חובה להזין מחיר קנייה`);
    else if (state.type === GoodsType.Consignment && (hasUnit || hasBox))
      issues.push(`שורה ${i + 1}: בקונסיגנציה אין מחיר קנייה`);
    if (
      !valid(boxCountSchema.required(), line.boxCount) ||
      !valid(itemsPerBoxSchema.required(), line.itemsPerBox)
    )
      issues.push(`שורה ${i + 1}: כמות לא תקינה`);
    if (hasUnit && (!valid(unitCostSchema.required(), line.unitCost) || !exactToAgora(line.unitCost as number)))
      issues.push(`שורה ${i + 1}: מחיר ליחידה לא תקין`);
    if (hasBox && !valid(boxPriceCentsSchema.required(), line.boxPriceCents))
      issues.push(`שורה ${i + 1}: מחיר לקרטון לא תקין`);
    const amountCents = hasUnit && hasBox ? null : purchaseLineAmountCents(line);
    return {
      product: product?.name ?? `מוצר ${line.productId}`,
      boxCount: line.boxCount,
      itemsPerBox: line.itemsPerBox,
      items: line.boxCount * line.itemsPerBox,
      boxPriceCents: line.boxPriceCents,
      unitCost: line.unitCost,
      amountCents,
    };
  });
  const totalCents = lines.every((l) => l.amountCents != null)
    ? lines.reduce((sum, l) => sum + (l.amountCents as number), 0)
    : null;
  const question = state.cancelled
    ? null
    : state.pending?.text ??
      (!season
        ? "באיזו עונה הרכישה?"
        : !supplier && !state.newSupplier
          ? "מאיזה ספק הרכישה? אפשר גם ספק חדש."
          : !state.type
            ? "רכישה רגילה או קונסיגנציה?"
            : state.lines.length === 0
              ? "מה השורות ברכישה? (מוצר, קרטונים, יחידות בקרטון, מחיר)"
              : null);
  return {
    revision: state.revision,
    season: season?.name ?? null,
    supplier: supplier?.name ?? null,
    newSupplierName: state.newSupplier?.name ?? null,
    type: state.type,
    consignmentPercent: state.consignmentPercent,
    lines,
    totalCents,
    readyForReview: issues.length === 0,
    saved: false,
    issues,
    question,
    cancelled: state.cancelled,
  };
}

interface PurchaseLineIntent {
  product: string;
  boxCount: number;
  itemsPerBox: number;
  unitCost?: number;
  boxPriceCents?: number;
}
interface PurchaseUpdateIntent {
  kind: "update";
  season?: string;
  supplier?: string;
  newSupplier?: PurchaseNewSupplierRef;
  clearNewSupplier?: true;
  type?: GoodsType;
  consignmentPercent?: number | null;
  setLines?: PurchaseLineIntent[];
  addLines?: PurchaseLineIntent[];
  removeProducts?: string[];
}

export function applyPurchaseProposalInterpretation(
  state: ChatPurchaseProposal,
  raw: unknown,
  text: string,
  expectedRevision: number,
  ctx: ProposalContext,
  catalog: PurchaseProposalCatalog,
): PurchaseProposalResult {
  const result = (
    outcome: PurchaseProposalResult["outcome"],
    reply: string,
    next: ChatPurchaseProposal = state,
  ): PurchaseProposalResult => ({
    state: next,
    preview: purchaseProposalPreview(next, ctx, catalog),
    outcome,
    reply,
  });
  if (
    typeof text !== "string" ||
    !text.trim() ||
    text.length > 4000 ||
    /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/u.test(text) ||
    expectedRevision !== state.revision ||
    !Number.isSafeInteger(expectedRevision) ||
    !valid(purchaseInterpretationSchema, raw)
  )
    return result("rejected", "לא שיניתי את ההצעה. צריך לבדוק את הפרטים ואת הגרסה.");
  if (state.cancelled || state.revision >= 9999)
    return result("rejected", "ההצעה סגורה לעריכה. לא נשמרה רכישה.");
  const intent = raw as PurchaseUpdateIntent | { kind: "clarify" | "cancel" };
  const preview = purchaseProposalPreview(state, ctx, catalog);
  if (intent.kind === "clarify")
    return result("clarify", preview.question ?? "איזה פרט של הרכישה לשנות?");
  if (intent.kind === "cancel") {
    if (!CANCEL_TESTS.some((re) => re.test(clean(text))))
      return result("rejected", "לא זוהתה בקשת ביטול מפורשת. ההצעה לא שונתה.");
    return result(
      "cancelled",
      "ההצעה בוטלה. לא נשמרה רכישה ולא נשמר ספק.",
      { ...state, cancelled: true, pending: null, revision: state.revision + 1 },
    );
  }
  const upd = intent as PurchaseUpdateIntent;
  // update: every name must be a literal mention of the user's own text.
  let seasonId = state.seasonId;
  let supplierId = state.supplierId;
  let newSupplier = state.newSupplier;
  let type = state.type;
  let consignmentPercent = state.consignmentPercent;
  let lines = state.lines.map((l) => ({ ...l }));
  if (upd.season !== undefined) {
    if (!literalMention(text, upd.season, "name"))
      return result("rejected", "שם העונה לא היה ברור. ההצעה לא שונתה.");
    const { row, ambiguous } = resolveOne(catalog.seasons, ctx.ownerId, upd.season);
    if (ambiguous)
      return result("clarify", "יש כמה עונות בשם הזה. באיזו עונה מדובר?");
    if (!row) return result("rejected", "העונה לא נמצאה. ההצעה לא שונתה.");
    seasonId = row.id;
  }
  if (upd.supplier !== undefined) {
    if (!literalMention(text, upd.supplier, "name"))
      return result("rejected", "שם הספק לא היה ברור. ההצעה לא שונתה.");
    const { row, ambiguous } = resolveOne(catalog.suppliers, ctx.ownerId, upd.supplier);
    if (ambiguous)
      return result("clarify", "יש כמה ספקים בשם הזה. לאיזה ספק התכוונת?");
    if (!row)
      return result(
        "clarify",
        `לא מצאתי ספק בשם "${clean(upd.supplier)}". להוסיף אותו כספק חדש?`,
      );
    supplierId = row.id;
    newSupplier = null;
  }
  if (upd.newSupplier !== undefined) {
    if (!literalMention(text, upd.newSupplier.name, "name"))
      return result("rejected", "שם הספק החדש לא היה ברור. ההצעה לא שונתה.");
    const clash = catalog.suppliers.some(
      (r) => r.ownerId === ctx.ownerId && canonical(r.name) === canonical(upd.newSupplier!.name),
    );
    if (clash)
      return result("clarify", "כבר קיים ספק בשם הזה. להשתמש בספק הקיים?");
    newSupplier = {
      name: clean(upd.newSupplier.name),
      ...(upd.newSupplier.phone ? { phone: clean(upd.newSupplier.phone) } : {}),
      ...(upd.newSupplier.email ? { email: clean(upd.newSupplier.email) } : {}),
    };
    supplierId = null;
  }
  if (upd.clearNewSupplier === true) newSupplier = null;
  if (upd.type !== undefined) type = upd.type;
  if (upd.consignmentPercent !== undefined)
    consignmentPercent = upd.consignmentPercent;
  const mapLines = (
    rawLines: NonNullable<typeof upd.setLines>,
  ): PurchaseProposalLine[] | { reply: string; clarify?: boolean } => {
    const mapped: PurchaseProposalLine[] = [];
    for (const rawLine of rawLines) {
      if (!literalMention(text, rawLine.product, "name"))
        return { reply: `המוצר "${clean(rawLine.product)}" לא היה ברור. ההצעה לא שונתה.` };
      const { row, ambiguous } = resolveOne(catalog.products, ctx.ownerId, rawLine.product);
      if (ambiguous)
        return { reply: `יש כמה מוצרים בשם "${clean(rawLine.product)}". לאיזה מוצר התכוונת?`, clarify: true };
      if (!row)
        return { reply: `לא מצאתי מוצר בשם "${clean(rawLine.product)}". ההצעה לא שונתה.` };
      mapped.push({
        productId: row.id,
        boxCount: rawLine.boxCount,
        itemsPerBox: rawLine.itemsPerBox,
        unitCost: rawLine.unitCost ?? null,
        boxPriceCents: rawLine.boxPriceCents ?? null,
      });
    }
    return mapped;
  };
  if (upd.setLines !== undefined) {
    const mapped = mapLines(upd.setLines);
    if (!Array.isArray(mapped))
      return result(mapped.clarify ? "clarify" : "rejected", mapped.reply);
    lines = mapped;
  }
  if (upd.addLines !== undefined) {
    const mapped = mapLines(upd.addLines);
    if (!Array.isArray(mapped))
      return result(mapped.clarify ? "clarify" : "rejected", mapped.reply);
    const merged = [...lines];
    for (const line of mapped) {
      if (merged.some((l) => l.productId === line.productId))
        return result(
          "clarify",
          `המוצר כבר מופיע ברכישה. לעדכן את השורה הקיימת במקום להוסיף?`,
        );
      merged.push(line);
    }
    if (merged.length > MAX_LINES)
      return result("rejected", `יותר מדי שורות (מקסימום ${MAX_LINES}). ההצעה לא שונתה.`);
    lines = merged;
  }
  if (upd.removeProducts !== undefined) {
    for (const name of upd.removeProducts) {
      if (!literalMention(text, name, "name"))
        return result("rejected", `המוצר "${clean(name)}" לא היה ברור. ההצעה לא שונתה.`);
      const { row } = resolveOne(catalog.products, ctx.ownerId, name);
      if (!row || !lines.some((l) => l.productId === row.id))
        return result("rejected", `המוצר "${clean(name)}" לא מופיע ברכישה. ההצעה לא שונתה.`);
      lines = lines.filter((l) => l.productId !== row.id);
    }
  }
  const next: ChatPurchaseProposal = {
    ...state,
    seasonId,
    supplierId,
    newSupplier,
    type,
    consignmentPercent,
    lines,
  };
  const nextPreview = purchaseProposalPreview({ ...next, revision: state.revision }, ctx, catalog);
  if (JSON.stringify({ seasonId, supplierId, newSupplier, type, consignmentPercent, lines }) ===
      JSON.stringify({ seasonId: state.seasonId, supplierId: state.supplierId, newSupplier: state.newSupplier, type: state.type, consignmentPercent: state.consignmentPercent, lines: state.lines }))
    return result(
      "unchanged",
      preview.question ?? "הפרטים כבר מופיעים בהצעה. לא נשמרה רכישה.",
    );
  if (nextPreview.issues.some((i) => /לא תקין|לא נמצא|בארכיון/.test(i)))
    return result("rejected", "אחד הפרטים אינו תקין. ההצעה הקודמת נשארה ללא שינוי.");
  const bumped: ChatPurchaseProposal = { ...next, revision: state.revision + 1 };
  return result(
    "updated",
    nextPreview.question ??
      "הצעת הרכישה מוכנה לבדיקה בלבד. לא נשמרה רכישה, ואין בשלב הזה פעולת שמירה.",
    bumped,
  );
}
