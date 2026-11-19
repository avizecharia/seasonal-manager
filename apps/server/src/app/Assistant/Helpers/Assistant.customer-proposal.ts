import Joi from "joi";
import {
  createCustomerSchema,
  type CreateCustomerInput,
} from "@seasonal-manager/shared-types";
import type { ProposalContext } from "./Assistant.order-proposal";

/** Pure proposal contract. No endpoint, model, service, database or save dependency.
 * The separately gated adapter supplies fixed-syntax fake interpretations, not NLU.
 */
type Fields = Pick<CreateCustomerInput, "name" | "phone" | "email">;
import type { CustomerProposal, CustomerProposalCatalogRow, CustomerProposalPreview } from "@seasonal-manager/shared-types";
export type { CustomerProposal, CustomerProposalCatalogRow, CustomerProposalPreview } from "@seasonal-manager/shared-types";
export interface CustomerProposalResult {
  state: CustomerProposal;
  preview: CustomerProposalPreview;
  outcome: "updated" | "unchanged" | "clarify" | "rejected" | "cancelled";
  reply: string;
}
const clean = (s: string) => s.normalize("NFC").trim().replace(/\s+/gu, " ");
const canonical = (s: string) => clean(s).toLowerCase();
const id = Joi.number().integer().positive().max(Number.MAX_SAFE_INTEGER).required();
// Extract the existing business validators. No parallel phone/email/name regexes.
const fieldsSchema = Joi.object({
  name: createCustomerSchema.extract("name").optional(),
  phone: createCustomerSchema.extract("phone").optional(),
  email: createCustomerSchema.extract("email").optional(),
}).unknown(false);
const patchSchema = fieldsSchema.keys({
  phone: createCustomerSchema.extract("phone").allow(null).optional(),
  email: createCustomerSchema.extract("email").allow(null).optional(),
}).min(1).required();
const stateSchema = Joi.object({
  version: Joi.valid(1).required(),
  id: Joi.string().min(1).max(100).required(),
  ownerId: id,
  conversationId: id,
  revision: Joi.number().integer().min(0).max(9999).required(),
  fields: fieldsSchema.required(),
  cancelled: Joi.boolean().required(),
}).unknown(false).required();
const contextSchema = stateSchema.fork(
  ["version", "revision", "fields", "cancelled", "id"],
  (schema) => schema.forbidden(),
).keys({
  draftId: Joi.string().min(1).max(100).required(),
  currentSeasonId: id.optional(),
});
const catalogSchema = Joi.array().max(1000).items(Joi.object({
  ownerId: id,
  name: createCustomerSchema.extract("name"),
  archived: Joi.boolean().required(),
}).unknown(false)).required();
/** Strict decoder for any untrusted interpreter output. Exported so the model path and the reducer share one schema. */
export const customerInterpretationSchema = Joi.alternatives().try(
  Joi.object({ kind: Joi.valid("update").required(), fields: patchSchema }).unknown(false),
  Joi.object({ kind: Joi.valid("clarify", "cancel").required() }).unknown(false),
).required();
export const valid = (schema: Joi.Schema, value: unknown) =>
  !schema.validate(value, { convert: false, abortEarly: false }).error;

/** Scope checks reject mismatched local snapshots. They do not authenticate a
 * client-supplied snapshot. Any future server adapter must own/load the state.
 */
function assertBound(state: CustomerProposal, ctx: ProposalContext): void {
  if (!valid(contextSchema, ctx) || !valid(stateSchema, state) ||
      state.ownerId !== ctx.ownerId || state.conversationId !== ctx.conversationId ||
      state.id !== ctx.draftId ||
      Object.values(state.fields).some((v) => clean(v) !== v))
    throw new Error("invalid_customer_proposal_scope_or_state");
}
export function newCustomerProposal(ctx: ProposalContext): CustomerProposal {
  const state: CustomerProposal = {
    version: 1, id: ctx.draftId, ownerId: ctx.ownerId,
    conversationId: ctx.conversationId, revision: 0, fields: {}, cancelled: false,
  };
  assertBound(state, ctx);
  return state;
}
export function customerProposalPreview(
  state: CustomerProposal,
  ctx: ProposalContext,
  catalog: readonly CustomerProposalCatalogRow[],
): CustomerProposalPreview {
  assertBound(state, ctx);
  if (!valid(catalogSchema, catalog)) throw new Error("invalid_customer_catalog");
  const issues: CustomerProposalPreview["issues"] = [];
  if (state.cancelled) issues.push("cancelled");
  if (!state.fields.name) issues.push("missing_name");
  // A conservative local review block includes archived names. Never select,
  // merge, restore or expose the conflicting record or another owner's data.
  if (state.fields.name && catalog.some((row) => row.ownerId === ctx.ownerId &&
      canonical(row.name) === canonical(state.fields.name!))) issues.push("duplicate_name");
  return {
    revision: state.revision, fields: { ...state.fields },
    readyForReview: issues.length === 0, saved: false, saveAvailable: false, issues,
    question: state.cancelled ? null : issues.includes("duplicate_name")
      ? "כבר קיים לקוח בשם הזה. מה השם השונה של הלקוח החדש?"
      : issues.includes("missing_name") ? "מה שם הלקוח החדש?" : null,
  };
}
// Literal mention guard only, not a language interpreter. Do not invent values
// supplied by a fake or future untrusted interpreter. Fail closed on paraphrase.
const literalMention = (text: string, value: string, field: keyof Fields) => {
  const source = canonical(text), target = canonical(value);
  let at = source.indexOf(target);
  while (at !== -1) {
    const before = at === 0 ? "" : source[at - 1];
    const after = source[at + target.length] ?? "";
    // One explicit Hebrew lamed prefix on a name is grammatical evidence,
    // not an arbitrary substring/stem match. Phone/email retain exact boundaries.
    const lamedName = field === 'name' && /^[\u0590-\u05ff]/u.test(target) && before === 'ל' &&
      (at === 1 || !/[\p{L}\p{N}]/u.test(source[at - 2]));
    if ((!before || !/[\p{L}\p{N}]/u.test(before) || lamedName) &&
        (!after || !/[\p{L}\p{N}]/u.test(after))) return true;
    at = source.indexOf(target, at + 1);
  }
  return false;
};
const clearMention = (text: string, field: "phone" | "email") =>
  (field === "phone"
    ? /^(?:מחק|הסר|תמחק|תסיר) (?:את )?(?:הטלפון|הטלפון של הלקוח)[.!?]?$/u
    : /^(?:מחק|הסר|תמחק|תסיר) (?:את )?(?:האימייל|המייל|כתובת המייל)[.!?]?$/u
  ).test(clean(text));

export function applyCustomerProposalInterpretation(
  state: CustomerProposal,
  raw: unknown,
  text: string,
  expectedRevision: number,
  ctx: ProposalContext,
  catalog: readonly CustomerProposalCatalogRow[],
): CustomerProposalResult {
  const preview = customerProposalPreview(state, ctx, catalog);
  const result = (outcome: CustomerProposalResult["outcome"], reply: string,
    next: CustomerProposal = state): CustomerProposalResult => ({
      state: next, preview: customerProposalPreview(next, ctx, catalog), outcome, reply,
    });
  if (typeof text !== "string" || !text.trim() || text.length > 2000 ||
      /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/u.test(text) ||
      expectedRevision !== state.revision || !Number.isSafeInteger(expectedRevision) ||
      !valid(customerInterpretationSchema, raw))
    return result("rejected", "לא שיניתי את ההצעה. צריך לבדוק את הפרטים ואת הגרסה.");
  if (state.cancelled || state.revision >= 9999)
    return result("rejected", "ההצעה סגורה לעריכה. לא נשמר לקוח.");
  const intent = raw as { kind: "update"; fields: Partial<Record<keyof Fields, string | null>> }
    | { kind: "clarify" | "cancel" };
  if (intent.kind === "clarify")
    return result("clarify", preview.question ?? "איזה פרט של הלקוח החדש לשנות?");
  if (intent.kind === "cancel") {
    if (!/^(?:בטל|בטל את ההצעה|בטל את הלקוח החדש)[.!?]?$/u.test(clean(text)))
      return result("rejected", "לא זוהתה בקשת ביטול מפורשת. ההצעה לא שונתה.");
    return result("cancelled", "ההצעה בוטלה. לא נשמר לקוח.", {
      ...state, fields: { ...state.fields }, cancelled: true, revision: state.revision + 1,
    });
  }
  if (!("fields" in intent)) return result("rejected", "ההצעה לא שונתה.");
  const fields = { ...state.fields };
  for (const key of Object.keys(intent.fields) as (keyof Fields)[]) {
    const value = intent.fields[key];
    if (value === null && key !== "name" && clearMention(text, key)) delete fields[key];
    else if (typeof value === "string" && literalMention(text, value, key)) fields[key] = clean(value);
    else return result("rejected", "הפרטים לא היו ברורים. ההצעה הקודמת נשארה ללא שינוי.");
  }
  if (!valid(fieldsSchema, fields)) return result("rejected", "אחד הפרטים אינו תקין. ההצעה לא שונתה.");
  if (["name", "phone", "email"].every((key) =>
      fields[key as keyof Fields] === state.fields[key as keyof Fields]))
    return result("unchanged", preview.question ?? "הפרטים כבר מופיעים בהצעה. לא נשמר לקוח.");
  const next = { ...state, fields, revision: state.revision + 1 };
  const nextPreview = customerProposalPreview(next, ctx, catalog);
  return result("updated", nextPreview.question ??
    "הצעת הלקוח מוכנה לבדיקה בלבד. לא נשמר לקוח, ואין בשלב הזה פעולת שמירה.", next);
}
