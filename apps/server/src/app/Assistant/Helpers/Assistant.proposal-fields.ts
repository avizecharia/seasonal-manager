/**
 * Generic pure machinery for chat field-proposals (supplier now; customer/order may
 * adopt later with explicit approval). Extracted so no lane copies these guards again.
 * No service, DAL, model, network or persistence dependency.
 */
import Joi from "joi";
import type { ProposalContext } from "@seasonal-manager/shared-types";

export const clean = (s: string) =>
  s.normalize("NFC").trim().replace(/\s+/gu, " ");
export const canonical = (s: string) => clean(s).toLowerCase();
export const valid = (schema: Joi.Schema, value: unknown) =>
  !schema.validate(value, { convert: false, abortEarly: false }).error;
export const positiveId = (x: unknown): x is number =>
  Number.isSafeInteger(x) && (x as number) > 0;

/** Wording per entity so shared logic never hardcodes customer/supplier nouns. */
export interface EntityLabels {
  indefinite: string; // "לקוח" / "ספק"
  definite: string; // "הלקוח" / "הספק"
  newDefinite: string; // "הלקוח החדש" / "הספק החדש"
  missingNameQuestion: string;
  duplicateNameQuestion: string;
  readyReply: string;
}

export interface FieldsProposalState<F extends string> {
  version: 1;
  id: string;
  ownerId: number;
  conversationId: number;
  revision: number;
  fields: Partial<Record<F, string>>;
  cancelled: boolean;
}
export interface NameCatalogRow {
  ownerId: number;
  name: string;
  archived: boolean;
}
export type NameProposalIssue = "cancelled" | "missing_name" | "duplicate_name";
export interface NameProposalPreview<F extends string> {
  revision: number;
  fields: Partial<Record<F, string>>;
  readyForReview: boolean;
  saved: boolean;
  saveAvailable: boolean;
  issues: NameProposalIssue[];
  question: string | null;
}
export interface FieldsProposalResult<
  F extends string,
  S extends FieldsProposalState<F>,
> {
  state: S;
  preview: NameProposalPreview<F>;
  outcome: "updated" | "unchanged" | "clarify" | "rejected" | "cancelled";
  reply: string;
}

/** Scope checks reject mismatched local snapshots. They do not authenticate a
 * client-supplied snapshot. The server adapter owns/loads the state. */
export function assertFieldsBound<F extends string>(
  state: FieldsProposalState<F>,
  ctx: ProposalContext,
  stateSchema: Joi.Schema,
  contextSchema: Joi.Schema,
): void {
  if (
    !valid(contextSchema, ctx) ||
    !valid(stateSchema, state) ||
    state.ownerId !== ctx.ownerId ||
    state.conversationId !== ctx.conversationId ||
    state.id !== ctx.draftId ||
    Object.values(state.fields).some((v) => clean(v as string) !== v)
  )
    throw new Error("invalid_fields_proposal_scope_or_state");
}
export function newFieldsProposal<F extends string>(
  ctx: ProposalContext,
  stateSchema: Joi.Schema,
  contextSchema: Joi.Schema,
): FieldsProposalState<F> {
  const state: FieldsProposalState<F> = {
    version: 1,
    id: ctx.draftId,
    ownerId: ctx.ownerId,
    conversationId: ctx.conversationId,
    revision: 0,
    fields: {},
    cancelled: false,
  };
  assertFieldsBound(state, ctx, stateSchema, contextSchema);
  return state;
}

/** Name-required preview with conservative duplicate detection (includes archived
 * names, never another owner's). Never selects, merges or restores a record. */
export function nameProposalPreview<F extends string>(
  state: FieldsProposalState<F>,
  ctx: ProposalContext,
  catalog: readonly NameCatalogRow[],
  labels: EntityLabels,
): NameProposalPreview<F> {
  const issues: NameProposalIssue[] = [];
  if (state.cancelled) issues.push("cancelled");
  if (!state.fields["name" as F]) issues.push("missing_name");
  if (
    state.fields["name" as F] &&
    catalog.some(
      (row) =>
        row.ownerId === ctx.ownerId &&
        canonical(row.name) === canonical(state.fields["name" as F]!),
    )
  )
    issues.push("duplicate_name");
  return {
    revision: state.revision,
    fields: { ...state.fields },
    readyForReview: issues.length === 0,
    saved: false,
    saveAvailable: false,
    issues,
    question: state.cancelled
      ? null
      : issues.includes("duplicate_name")
        ? labels.duplicateNameQuestion
        : issues.includes("missing_name")
          ? labels.missingNameQuestion
          : null,
  };
}

/** Literal mention guard only, not a language interpreter. Never invent values
 * supplied by a fake or future untrusted interpreter. Fail closed on paraphrase.
 * One explicit grammatical one-letter Hebrew prefix on a name (ל/ב/מ: to/in/from)
 * at a word boundary is grammatical evidence, not an arbitrary substring/stem
 * match. Other prefixes (ה/ו/כ/ש) stay rejected: they are not part of this
 * guard's narrow contract. Phone/email retain exact boundaries. */
export const literalMention = (
  text: string,
  value: string,
  field: "name" | "phone" | "email" | (string & {}),
) => {
  const source = canonical(text),
    target = canonical(value);
  let at = source.indexOf(target);
  while (at !== -1) {
    const before = at === 0 ? "" : source[at - 1];
    const after = source[at + target.length] ?? "";
    const prefixedName =
      field === "name" &&
      /^[֐-׿]/u.test(target) &&
      (before === "ל" || before === "ב" || before === "מ") &&
      (at === 1 || !/[\p{L}\p{N}]/u.test(source[at - 2]));
    if (
      (!before || !/[\p{L}\p{N}]/u.test(before) || prefixedName) &&
      (!after || !/[\p{L}\p{N}]/u.test(after))
    )
      return true;
    at = source.indexOf(target, at + 1);
  }
  return false;
};
export const clearMention = (
  text: string,
  field: "phone" | "email",
  labels: EntityLabels,
) =>
  (field === "phone"
    ? new RegExp(
        `^(?:מחק|הסר|תמחק|תסיר) (?:את )?(?:הטלפון|הטלפון של ${labels.definite})[.!?]?$`,
        "u",
      )
    : /^(?:מחק|הסר|תמחק|תסיר) (?:את )?(?:האימייל|המייל|כתובת המייל)[.!?]?$/u
  ).test(clean(text));

export interface FieldsApplyConfig<
  F extends string,
  S extends FieldsProposalState<F>,
> {
  labels: EntityLabels;
  fieldNames: readonly F[];
  fieldsSchema: Joi.Schema;
  interpretationSchema: Joi.Schema;
  cancelTests: readonly RegExp[];
  preview: (
    state: S,
    ctx: ProposalContext,
    catalog: readonly NameCatalogRow[],
  ) => NameProposalPreview<F>;
}

/** Shared reducer for untrusted interpreter output. Every update must be a literal
 * mention of the user's own text; a paraphrase rejects without changing state. */
export function applyFieldsInterpretation<
  F extends string,
  S extends FieldsProposalState<F>,
>(
  state: S,
  raw: unknown,
  text: string,
  expectedRevision: number,
  ctx: ProposalContext,
  catalog: readonly NameCatalogRow[],
  cfg: FieldsApplyConfig<F, S>,
): FieldsProposalResult<F, S> {
  const preview = cfg.preview(state, ctx, catalog);
  const result = (
    outcome: FieldsProposalResult<F, S>["outcome"],
    reply: string,
    next: S = state,
  ): FieldsProposalResult<F, S> => ({
    state: next,
    preview: cfg.preview(next, ctx, catalog),
    outcome,
    reply,
  });
  if (
    typeof text !== "string" ||
    !text.trim() ||
    text.length > 2000 ||
    /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/u.test(text) ||
    expectedRevision !== state.revision ||
    !Number.isSafeInteger(expectedRevision) ||
    !valid(cfg.interpretationSchema, raw)
  )
    return result("rejected", "לא שיניתי את ההצעה. צריך לבדוק את הפרטים ואת הגרסה.");
  if (state.cancelled || state.revision >= 9999)
    return result(
      "rejected",
      `ההצעה סגורה לעריכה. לא נשמר ${cfg.labels.indefinite}.`,
    );
  const intent = raw as
    | { kind: "update"; fields: Partial<Record<F, string | null>> }
    | { kind: "clarify" | "cancel" };
  if (intent.kind === "clarify")
    return result(
      "clarify",
      preview.question ?? `איזה פרט של ${cfg.labels.newDefinite} לשנות?`,
    );
  if (intent.kind === "cancel") {
    if (!cfg.cancelTests.some((re) => re.test(clean(text))))
      return result("rejected", "לא זוהתה בקשת ביטול מפורשת. ההצעה לא שונתה.");
    return result("cancelled", `ההצעה בוטלה. לא נשמר ${cfg.labels.indefinite}.`, {
      ...state,
      fields: { ...state.fields },
      cancelled: true,
      revision: state.revision + 1,
    });
  }
  if (!("fields" in intent)) return result("rejected", "ההצעה לא שונתה.");
  const fields: Partial<Record<F, string>> = { ...state.fields };
  for (const key of Object.keys(intent.fields) as F[]) {
    const value = intent.fields[key];
    if (value === null && key !== ("name" as F) && clearMention(text, key as "phone" | "email", cfg.labels))
      delete fields[key];
    else if (typeof value === "string" && literalMention(text, value, key))
      fields[key] = clean(value);
    else
      return result(
        "rejected",
        "הפרטים לא היו ברורים. ההצעה הקודמת נשארה ללא שינוי.",
      );
  }
  if (!valid(cfg.fieldsSchema, fields))
    return result("rejected", "אחד הפרטים אינו תקין. ההצעה לא שונתה.");
  if (cfg.fieldNames.every((key) => fields[key] === state.fields[key]))
    return result(
      "unchanged",
      preview.question ??
        `הפרטים כבר מופיעים בהצעה. לא נשמר ${cfg.labels.indefinite}.`,
    );
  const next = { ...state, fields, revision: state.revision + 1 };
  const nextPreview = cfg.preview(next, ctx, catalog);
  return result("updated", nextPreview.question ?? cfg.labels.readyReply, next);
}
