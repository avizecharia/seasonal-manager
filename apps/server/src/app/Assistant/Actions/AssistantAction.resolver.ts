import {affirmativeActionText,literalMask} from './AssistantAction.literals';
import {literalEnumValue} from './AssistantAction.enum-evidence';
import {explicitCatalogClears} from './AssistantAction.clear-evidence';
import {fullExplicitNames} from './AssistantAction.name-bounds';
/**
 * Catalog action candidate resolver (part B): server-owned semantic binding of
 * managed ID-free action candidates to real owned records and canonical inputs
 * for the 12 catalog kinds (customer/supplier/product create, update, remove,
 * restore).
 *
 * Trust model: the candidate is untrusted model output. This module never
 * trusts model IDs (the decoder forbids them), never spreads raw model fields
 * into an action, and never writes to the DB, calls a provider, or activates
 * anything. It only READS owned rows through an injected read port, binds
 * labels to exactly one owned record, maps enums through the canonical Hebrew
 * labels, checks boolean evidence semantics, and validates the assembled
 * input with the canonical shared Joi schemas before emitting an action.
 * Anything ambiguous, missing, or unsupported returns null (the caller turns
 * that into a clarification, never a guess).
 *
 * Coverage: catalog kinds only. order/purchase/payment/check/season kinds
 * return null here: their semantics (inventory allocation, packing, money,
 * payments, closing) belong to the transactions/accounting lanes and need
 * server-validated explicit selection or preflight data this resolver does
 * not have. The `extra` registry slot lets those lanes register their own
 * per-kind resolvers without touching this file.
 *
 * Group/refs: the bridge threads earlier server-resolved actions into the
 * context. Product creation may bind one earlier uniquely named supplier
 * creation with a server-generated ref. Model-selected ids/refs are rejected.
 */
import { DataSource } from 'typeorm';
import {
  CUSTOMER_TYPE_LABELS,
  CustomerType,
  validateCustomerInput,
  validateCustomerUpdate,
  validateProductInput,
  validateProductUpdate,
  validateSupplierInput,
  validateSupplierUpdate,
} from '@seasonal-manager/shared-types';
import {
  CustomerEntity,
  ProductEntity,
  SeasonEntity,
  SupplierEntity,
} from '../../entities/entities';
import type {
  AssistantAction,
  AssistantActionKind,
} from './AssistantAction.contract';
import type {
  ActionCandidate,
  ActionCandidateField,
} from './AssistantAction.candidate';
import type {
  ActionChatContext,
  ServerActionCandidateResolver,
} from './AssistantAction.interpreter';

export interface OwnedNameRow {
  id: number;
  name: string;
  archivedAt?: number | null;
}
export interface OwnedProductRow extends OwnedNameRow {
  categoryId: number;
  supplierId: number;
}
export interface OwnedSeasonRow {
  id: number;
  name: string;
  categoryId: number;
}

/** Read-only data the resolver needs. Core wires this to real repositories;
 * no method here may mutate. */
export interface ActionResolverReads {
  listCustomers(ownerId: number): Promise<readonly OwnedNameRow[]>;
  listSuppliers(ownerId: number): Promise<readonly OwnedNameRow[]>;
  listProducts(ownerId: number): Promise<readonly OwnedProductRow[]>;
  listSeasons(ownerId: number): Promise<readonly OwnedSeasonRow[]>;
}

/** TypeORM read port over the real tables, scoped explicitly by owner id.
 * Read-only: find with select, never save/update/delete. */
export function createTypeOrmActionResolverReads(ds: DataSource): ActionResolverReads {
  return {
    listCustomers: (ownerId) =>
      ds.getRepository(CustomerEntity).find({
        where: { userId: ownerId },
        select: { id: true, name: true, archivedAt: true },
      }),
    listSuppliers: (ownerId) =>
      ds.getRepository(SupplierEntity).find({
        where: { userId: ownerId },
        select: { id: true, name: true, archivedAt: true },
      }),
    listProducts: (ownerId) =>
      ds.getRepository(ProductEntity).find({
        where: { userId: ownerId },
        select: { id: true, name: true, categoryId: true, supplierId: true, archivedAt: true },
      }),
    listSeasons: (ownerId) =>
      ds.getRepository(SeasonEntity).find({
        where: { userId: ownerId },
        select: { id: true, name: true, categoryId: true },
      }),
  };
}

const clean = (s: string) => s.normalize('NFC').trim().replace(/\s+/gu, ' ');
const canonical = (s: string) => clean(s).toLowerCase();

/** Binds a literal label to exactly one owned record. Zero or several
 * canonical matches mean the label is unknown or ambiguous: never guessed. */
function bindUnique<T extends { id: number; name: string }>(
  rows: readonly T[],
  label: string,
): T | null {
  const target = canonical(label);
  if (!target) return null;
  const hits = rows.filter((r) => canonical(r.name) === target);
  return hits.length === 1 ? hits[0] : null;
}

type Field = ActionCandidateField | undefined;
const fieldOf = (c: Readonly<ActionCandidate>, path: string): Field =>
  c.fields.find((f) => f.path === path);
const stringField = (c: Readonly<ActionCandidate>, path: string): string | null | undefined => {
  const f = fieldOf(c, path);
  if (!f) return undefined;
  return f.value === null ? null : typeof f.value === 'string' ? clean(f.value) : undefined;
};
const numberField = (c: Readonly<ActionCandidate>, path: string): number | null | undefined => {
  const f = fieldOf(c, path);
  if (!f) return undefined;
  return f.value === null ? null : typeof f.value === 'number' && Number.isFinite(f.value) ? f.value : undefined;
};

/** carryOver boolean: the decoder cannot verify meaning. The evidence span
 * must agree: a negated span ('לא עובר...') only yields false, an unnegated
 * carry-over span only true. Anything else is unverifiable. */
function booleanField(c: Readonly<ActionCandidate>, path: string,userText:string): boolean | undefined {
  const f = fieldOf(c, path);if(!f||typeof f.value!=='boolean')return undefined;
  const meanings=(text:string,source:boolean)=>{const visible=literalMask(text);const found=new Set<boolean>();if(visible===null)return found;const r=source?/(?<![\p{L}\p{N}_])(?:(לא)\s+)?עובר(?:ת|ים|ות)?\s+לעונה(?:\s+הבאה)?(?![\p{L}\p{N}_])/gu:/(?<![\p{L}\p{N}_])(?:(לא)\s+)?עובר(?:ת|ים|ות)?(?![\p{L}\p{N}_])/gu;for(const m of visible.matchAll(r))found.add(!m[1]);return found;};
  const own=meanings(clean(f.evidence),false),actual=meanings(userText,true);
  return own.size===1&&actual.size===1&&own.has(f.value)&&actual.has(f.value)?f.value:undefined;
}

/** Customer type: the 'type' path is exempt from the decoder's literal check,
 * so the meaning is verified here against the canonical Hebrew labels (the
 * exact enum value is also accepted). Unknown wording is unsupported. */
function customerType(c: Readonly<ActionCandidate>,userText:string): CustomerType | null | undefined {
  const f = fieldOf(c, 'type');
  if (!f) return undefined;
  if (f.value === null) return null;
  if (typeof f.value !== 'string') return undefined;
  const value = canonical(f.value);
  for (const [type, label] of Object.entries(CUSTOMER_TYPE_LABELS))
    if (canonical(label) === value || type === value){
      const aliases=Object.fromEntries(Object.entries(CUSTOMER_TYPE_LABELS).map(([key,name])=>[key,[key,name,...name.split('/'),name.replace(/^לקוח\s+/u,'')]]));
      return literalEnumValue<CustomerType>({...f,value:type},aliases,userText);
    }
  return undefined;
}

/** Defense in depth: every evidence span must be a literal substring of the
 * current user message, and string values must appear inside their evidence
 * (enum paths type/status/method are verified semantically instead). */
function evidenceHolds(c: Readonly<ActionCandidate>, userText: string): boolean {
  if (c.target && (!userText.includes(c.target.evidence) || !c.target.evidence.includes(c.target.label)))
    return false;
  for (const f of c.fields) {
    if (!userText.includes(f.evidence)) return false;
    if (typeof f.value === 'string' && !['type', 'status', 'method'].includes(f.path) && !f.evidence.includes(f.value))
      return false;
  }
  return true;
}

const CATALOG_KINDS: ReadonlySet<string> = new Set([
  'customer.create', 'customer.update', 'customer.remove', 'customer.restore',
  'supplier.create', 'supplier.update', 'supplier.remove', 'supplier.restore',
  'product.create', 'product.update', 'product.remove', 'product.restore',
]);

type KindResolver = (
  candidate: Readonly<ActionCandidate>,
  context: Readonly<ActionChatContext>,
) => Promise<AssistantAction | null>;

export class AssistantActionResolver {
  constructor(
    private readonly reads: ActionResolverReads,
    /** Per-kind resolvers other lanes register (order/purchase/payment/...
     * kinds). A kind registered here wins; unregistered non-catalog kinds
     * return null. */
    private readonly extra: Partial<Record<AssistantActionKind, KindResolver>> = {},
  ) {}

  readonly resolve: ServerActionCandidateResolver = async (candidate, userText, context) => {
    if (!candidate || !affirmativeActionText(userText,candidate)||!explicitCatalogClears(candidate)||!evidenceHolds(candidate, userText)||!fullExplicitNames(candidate,userText)) return null;
    // Every supplied catalog field is consumed or rejected before optional
    // readers can turn an invalid present value into an absent value.
    if(CATALOG_KINDS.has(candidate.kind)&&candidate.fields.some(f=>
      (['name','phone','email','season','supplier','species','grade','type'].includes(f.path)&&f.value!==null&&typeof f.value!=='string')||
      (['basePrice','purchaseCost','alertThreshold'].includes(f.path)&&f.value!==null&&typeof f.value!=='number')
    ))return null;
    const custom = this.extra[candidate.kind];
    if (custom) {
      const one = await custom(candidate, context);
      return one ? [one] : null;
    }
    if (!CATALOG_KINDS.has(candidate.kind)) return null;
    const one = await this.catalog(candidate, context,userText);
    return one ? [one] : null;
  };

  private async catalog(
    c: Readonly<ActionCandidate>,
    ctx: Readonly<ActionChatContext>,
    userText:string,
  ): Promise<AssistantAction | null> {
    switch (c.kind) {
      case 'customer.create':
        return this.createCustomer(c,userText);
      case 'customer.update':
        return this.updateCustomer(c, ctx,userText);
      case 'customer.remove':
        return this.removeNamed(c, ctx, 'customer');
      case 'customer.restore':
        return this.restoreNamed(c, ctx, 'customer');
      case 'supplier.create':
        return this.createSupplier(c);
      case 'supplier.update':
        return this.updateSupplier(c, ctx);
      case 'supplier.remove':
        return this.removeNamed(c, ctx, 'supplier');
      case 'supplier.restore':
        return this.restoreNamed(c, ctx, 'supplier');
      case 'product.create':
        return this.createProduct(c, ctx,userText);
      case 'product.update':
        return this.updateProduct(c, ctx,userText);
      case 'product.remove':
        return this.removeProduct(c, ctx);
      case 'product.restore':
        return this.restoreProduct(c, ctx);
      default:
        return null;
    }
  }

  // ---------- customer ----------

  private createCustomer(c: Readonly<ActionCandidate>,userText:string): AssistantAction | null {
    const name = stringField(c, 'name');
    if (!name) return null;
    const input: Record<string, unknown> = { name };
    const phone = stringField(c, 'phone');
    if (phone !== undefined) input.phone = phone;
    const email = stringField(c, 'email');
    if (email !== undefined) input.email = email;
    const type = customerType(c,userText);
    if (fieldOf(c, 'type') && type === undefined) return null; // wording not mappable
    if (type !== undefined) input.type = type;
    const validated = validateCustomerInput(input);
    if ('errors' in validated) return null;
    return { kind: c.kind, input: validated.value as unknown as Record<string, unknown> };
  }

  private async updateCustomer(
    c: Readonly<ActionCandidate>,
    ctx: Readonly<ActionChatContext>,
    userText:string,
  ): Promise<AssistantAction | null> {
    const rows = await this.reads.listCustomers(ctx.ownerId);
    const bound = c.target ? bindUnique(rows, c.target.label) : null;
    if (!bound) return null;
    const patch: Record<string, unknown> = {};
    const name = stringField(c, 'name');
    if (name !== undefined) {
      if (!name) return null; // a name is never cleared
      patch.name = name;
    }
    const phone = stringField(c, 'phone');
    if (phone !== undefined) patch.phone = phone;
    const email = stringField(c, 'email');
    if (email !== undefined) patch.email = email;
    const type = customerType(c,userText);
    if (fieldOf(c, 'type') && type === undefined) return null;
    if (type !== undefined) patch.type = type;
    const validated = validateCustomerUpdate(patch);
    if ('errors' in validated) return null;
    return { kind: c.kind, targetId: bound.id, input: validated.value as unknown as Record<string, unknown> };
  }

  /** remove binds an active record (an archived one is already out of the
   * lists); restore binds an archived one. Never the other way around. */
  private async removeNamed(
    c: Readonly<ActionCandidate>,
    ctx: Readonly<ActionChatContext>,
    entity: 'customer' | 'supplier',
  ): Promise<AssistantAction | null> {
    const rows = (entity === 'customer'
      ? await this.reads.listCustomers(ctx.ownerId)
      : await this.reads.listSuppliers(ctx.ownerId)
    ).filter((r) => !r.archivedAt);
    const bound = c.target ? bindUnique(rows, c.target.label) : null;
    return bound ? { kind: c.kind, targetId: bound.id } : null;
  }

  private async restoreNamed(
    c: Readonly<ActionCandidate>,
    ctx: Readonly<ActionChatContext>,
    entity: 'customer' | 'supplier',
  ): Promise<AssistantAction | null> {
    const rows = (entity === 'customer'
      ? await this.reads.listCustomers(ctx.ownerId)
      : await this.reads.listSuppliers(ctx.ownerId)
    ).filter((r) => !!r.archivedAt);
    const bound = c.target ? bindUnique(rows, c.target.label) : null;
    return bound ? { kind: c.kind, targetId: bound.id } : null;
  }

  // ---------- supplier ----------

  private createSupplier(c: Readonly<ActionCandidate>): AssistantAction | null {
    const name = stringField(c, 'name');
    if (!name) return null;
    const input: Record<string, unknown> = { name };
    const phone = stringField(c, 'phone');
    if (phone !== undefined) input.phone = phone;
    const email = stringField(c, 'email');
    if (email !== undefined) input.email = email;
    const validated = validateSupplierInput(input);
    if ('errors' in validated) return null;
    return { kind: c.kind, input: validated.value as unknown as Record<string, unknown> };
  }

  private async updateSupplier(
    c: Readonly<ActionCandidate>,
    ctx: Readonly<ActionChatContext>,
  ): Promise<AssistantAction | null> {
    const rows = await this.reads.listSuppliers(ctx.ownerId);
    const bound = c.target ? bindUnique(rows, c.target.label) : null;
    if (!bound) return null;
    const patch: Record<string, unknown> = {};
    const name = stringField(c, 'name');
    if (name !== undefined) {
      if (!name) return null;
      patch.name = name;
    }
    const phone = stringField(c, 'phone');
    if (phone !== undefined) patch.phone = phone;
    const email = stringField(c, 'email');
    if (email !== undefined) patch.email = email;
    const validated = validateSupplierUpdate(patch);
    if ('errors' in validated) return null;
    return { kind: c.kind, targetId: bound.id, input: validated.value as unknown as Record<string, unknown> };
  }

  // ---------- product ----------

  /** Season binding: an explicit literal season label must bind uniquely; a
   * missing one falls back to the server-provided current season, verified
   * owned. Never a guessed season. */
  private async seasonId(
    c: Readonly<ActionCandidate>,
    ctx: Readonly<ActionChatContext>,
  ): Promise<number | null> {
    const seasons = await this.reads.listSeasons(ctx.ownerId);
    const label = stringField(c, 'season');
    if (label !== undefined) {
      if (!label) return null;
      return bindUnique(seasons, label)?.id ?? null;
    }
    if (ctx.currentSeasonId === undefined) return null;
    return seasons.some((s) => s.id === ctx.currentSeasonId) ? ctx.currentSeasonId : null;
  }

  private async createProduct(
    c: Readonly<ActionCandidate>,
    ctx: Readonly<ActionChatContext>,
    userText:string,
  ): Promise<AssistantAction | null> {
    const name = stringField(c, 'name');
    if (!name) return null;
    const supplierLabel = stringField(c, 'supplier');
    if (!supplierLabel) return null;
    const suppliers = await this.reads.listSuppliers(ctx.ownerId);
    const existing = bindUnique(suppliers.filter((s) => !s.archivedAt), supplierLabel);
    // Group linking (core-owned refs): with no existing active same-name
    // supplier, the label may name exactly one EARLIER supplier.create in the
    // same envelope (context.resolvedActions, server-resolved, server-named
    // candidate_<index> refs - never model-authored). Two matching creates
    // (duplicate group) or a missing ref reject the whole candidate.
    let supplierId: number | { $ref: string };
    if (existing) {
      supplierId = existing.id;
    } else {
      const target = canonical(supplierLabel);
      const earlier = (ctx.resolvedActions ?? []).filter(
        (a) =>
          a.kind === 'supplier.create' &&
          typeof a.input?.name === 'string' &&
          canonical(a.input.name as string) === target,
      );
      if (earlier.length !== 1 || !earlier[0].ref) return null;
      supplierId = { $ref: earlier[0].ref };
    }
    const seasonId = await this.seasonId(c, ctx);
    if (seasonId === null) return null;
    // A $ref placeholder validates as a stand-in positive id; every remaining
    // field goes through the canonical schema before the ref is emitted.
    const input: Record<string, unknown> = {
      seasonId,
      supplierId: typeof supplierId === 'number' ? supplierId : 1,
      name,
    };
    const species = stringField(c, 'species');
    if (species !== undefined) input.species = species;
    const grade = stringField(c, 'grade');
    if (grade !== undefined) input.grade = grade;
    const carryOver = booleanField(c, 'carryOver',userText);
    if (fieldOf(c, 'carryOver') && carryOver === undefined) return null;
    if (carryOver !== undefined) input.carryOver = carryOver;
    const basePrice = numberField(c, 'basePrice');
    if (basePrice === undefined || basePrice === null) return null;
    input.basePrice = basePrice;
    const purchaseCost = numberField(c, 'purchaseCost');
    if (purchaseCost !== undefined) input.purchaseCost = purchaseCost;
    const alertThreshold = numberField(c, 'alertThreshold');
    if (alertThreshold !== undefined) input.alertThreshold = alertThreshold;
    const validated = validateProductInput(input);
    if ('errors' in validated) return null;
    const value = validated.value as unknown as Record<string, unknown>;
    if (typeof supplierId !== 'number') value.supplierId = supplierId;
    return { kind: c.kind, input: value };
  }

  private productPatch(c: Readonly<ActionCandidate>,userText:string): Record<string, unknown> | null {
    const patch: Record<string, unknown> = {};
    const name = stringField(c, 'name');
    if (name !== undefined) {
      if (!name) return null;
      patch.name = name;
    }
    for (const key of ['species', 'grade'] as const) {
      const value = stringField(c, key);
      if (value !== undefined) patch[key] = value;
    }
    const carryOver = booleanField(c, 'carryOver',userText);
    if (fieldOf(c, 'carryOver') && carryOver === undefined) return null;
    if (carryOver !== undefined) patch.carryOver = carryOver;
    for (const key of ['basePrice', 'purchaseCost', 'alertThreshold'] as const) {
      const value = numberField(c, key);
      if (value !== undefined) patch[key] = value;
    }
    const validated = validateProductUpdate(patch);
    if ('errors' in validated) return null;
    return validated.value as unknown as Record<string, unknown>;
  }

  private async updateProduct(
    c: Readonly<ActionCandidate>,
    ctx: Readonly<ActionChatContext>,
    userText:string,
  ): Promise<AssistantAction | null> {
    const rows = await this.reads.listProducts(ctx.ownerId);
    const bound = c.target ? bindUnique(rows, c.target.label) : null;
    if (!bound) return null;
    const patch = this.productPatch(c,userText);
    if (!patch) return null;
    return { kind: c.kind, targetId: bound.id, input: patch };
  }

  private async removeProduct(
    c: Readonly<ActionCandidate>,
    ctx: Readonly<ActionChatContext>,
  ): Promise<AssistantAction | null> {
    const rows = (await this.reads.listProducts(ctx.ownerId)).filter((r) => !r.archivedAt);
    const bound = c.target ? bindUnique(rows, c.target.label) : null;
    return bound ? { kind: c.kind, targetId: bound.id } : null;
  }

  private async restoreProduct(
    c: Readonly<ActionCandidate>,
    ctx: Readonly<ActionChatContext>,
  ): Promise<AssistantAction | null> {
    const rows = (await this.reads.listProducts(ctx.ownerId)).filter((r) => !!r.archivedAt);
    const bound = c.target ? bindUnique(rows, c.target.label) : null;
    return bound ? { kind: c.kind, targetId: bound.id } : null;
  }
}
