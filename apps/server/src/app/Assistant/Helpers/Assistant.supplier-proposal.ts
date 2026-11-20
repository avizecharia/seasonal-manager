/**
 * Supplier chat-proposal: pure contract/reducer on the shared proposal-fields core.
 * Validators are extracted from the existing createSupplierSchema - no parallel
 * name/phone/email rules. No endpoint, model, service, database or save dependency.
 */
import Joi from "joi";
import {
  createSupplierSchema,
  type CreateSupplierInput,
  type ProposalContext,
  type SupplierProposal,
  type SupplierProposalCatalogRow,
  type SupplierProposalPreview,
} from "@seasonal-manager/shared-types";
import {
  applyFieldsInterpretation,
  assertFieldsBound,
  nameProposalPreview,
  newFieldsProposal,
  positiveId,
  valid,
  type EntityLabels,
  type FieldsApplyConfig,
  type FieldsProposalResult,
  type NameCatalogRow,
} from "./Assistant.proposal-fields";

type Fields = Pick<CreateSupplierInput, "name" | "phone" | "email">;
export type { SupplierProposal, SupplierProposalCatalogRow, SupplierProposalPreview };
export type SupplierProposalResult = FieldsProposalResult<
  keyof Fields & string,
  SupplierProposal
>;

const id = Joi.number()
  .integer()
  .positive()
  .max(Number.MAX_SAFE_INTEGER)
  .required();
// Extract the existing business validators. No parallel phone/email/name regexes.
const fieldsSchema = Joi.object({
  name: createSupplierSchema.extract("name").optional(),
  phone: createSupplierSchema.extract("phone").optional(),
  email: createSupplierSchema.extract("email").optional(),
}).unknown(false);
const patchSchema = fieldsSchema
  .keys({
    phone: createSupplierSchema.extract("phone").allow(null).optional(),
    email: createSupplierSchema.extract("email").allow(null).optional(),
  })
  .min(1)
  .required();
const stateSchema = Joi.object({
  version: Joi.valid(1).required(),
  id: Joi.string().min(1).max(100).required(),
  ownerId: id,
  conversationId: id,
  revision: Joi.number().integer().min(0).max(9999).required(),
  fields: fieldsSchema.required(),
  cancelled: Joi.boolean().required(),
})
  .unknown(false)
  .required();
const contextSchema = stateSchema
  .fork(["version", "revision", "fields", "cancelled", "id"], (schema) =>
    schema.forbidden(),
  )
  .keys({
    draftId: Joi.string().min(1).max(100).required(),
    currentSeasonId: id.optional(),
  });
const catalogSchema = Joi.array()
  .max(1000)
  .items(
    Joi.object({
      ownerId: id,
      name: createSupplierSchema.extract("name"),
      archived: Joi.boolean().required(),
    }).unknown(false),
  )
  .required();

/** Strict decoder for any untrusted interpreter output. The model path and the
 * reducer share this one schema. */
export const supplierInterpretationSchema = Joi.alternatives()
  .try(
    Joi.object({
      kind: Joi.valid("update").required(),
      fields: patchSchema,
    }).unknown(false),
    Joi.object({ kind: Joi.valid("clarify", "cancel").required() }).unknown(false),
  )
  .required();

export const SUPPLIER_LABELS: EntityLabels = {
  indefinite: "ספק",
  definite: "הספק",
  newDefinite: "הספק החדש",
  missingNameQuestion: "מה שם הספק החדש?",
  duplicateNameQuestion: "כבר קיים ספק בשם הזה. מה השם השונה של הספק החדש?",
  readyReply: "הצעת הספק מוכנה לבדיקה בלבד. לא נשמר ספק, ואין בשלב הזה פעולת שמירה.",
};
const CANCEL_TESTS = [
  /^(?:בטל|בטל את ההצעה|בטל את הספק|בטל את הספק החדש)[.!?]?$/u,
];

const assertBound = (state: SupplierProposal, ctx: ProposalContext): void =>
  assertFieldsBound(state, ctx, stateSchema, contextSchema);

export function newSupplierProposal(ctx: ProposalContext): SupplierProposal {
  return newFieldsProposal(ctx, stateSchema, contextSchema) as SupplierProposal;
}

export function supplierProposalPreview(
  state: SupplierProposal,
  ctx: ProposalContext,
  catalog: readonly SupplierProposalCatalogRow[],
): SupplierProposalPreview {
  assertBound(state, ctx);
  if (!valid(catalogSchema, catalog)) throw new Error("invalid_supplier_catalog");
  return nameProposalPreview(
    state,
    ctx,
    catalog as readonly NameCatalogRow[],
    SUPPLIER_LABELS,
  ) as SupplierProposalPreview;
}

const APPLY_CONFIG: FieldsApplyConfig<keyof Fields & string, SupplierProposal> = {
  labels: SUPPLIER_LABELS,
  fieldNames: ["name", "phone", "email"],
  fieldsSchema,
  interpretationSchema: supplierInterpretationSchema,
  cancelTests: CANCEL_TESTS,
  preview: supplierProposalPreview,
};

export function applySupplierProposalInterpretation(
  state: SupplierProposal,
  raw: unknown,
  text: string,
  expectedRevision: number,
  ctx: ProposalContext,
  catalog: readonly SupplierProposalCatalogRow[],
): SupplierProposalResult {
  return applyFieldsInterpretation(
    state,
    raw,
    text,
    expectedRevision,
    ctx,
    catalog,
    APPLY_CONFIG,
  );
}
