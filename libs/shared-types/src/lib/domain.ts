import { roundToAgorot } from './money';

export enum Species {
  Etrog = 'etrog',
  Lulav = 'lulav',
  Hadas = 'hadas',
  Aravah = 'aravah',
}

export enum Grade {
  Mehudar = 'mehudar',
  A = 'a',
  B = 'b',
  Regular = 'regular',
}

export enum Moisture {
  Dry = 'dry',
  Wet = 'wet',
}

export enum BoxClosure {
  Spoiled = 'spoiled',
  Discarded = 'discarded',
}

export enum ClosingAction {
  Keep = 'keep',
  Spoil = 'spoil',
  Discard = 'discard',
}

export enum GoodsType {
  Regular = 'regular',
  Consignment = 'consignment',
}

export enum SaleMode {
  OnSpot = 'on_spot',
  PreOrder = 'pre_order',
  OnCredit = 'on_credit',
}

export enum OrderStatus {
  Draft = 'draft',
  Active = 'active',
  Cancelled = 'cancelled',
}

export enum PurchaseStatus {
  Draft = 'draft',
  Active = 'active',
  Fulfilled = 'fulfilled',
}

export enum PaymentMethod {
  Cash = 'cash',
  Check = 'check',
  BankTransfer = 'bank_transfer',
  Bit = 'bit',
  Card = 'card',
}

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  [PaymentMethod.Cash]: 'מזומן',
  [PaymentMethod.Check]: "צ'ק",
  [PaymentMethod.BankTransfer]: 'העברה בנקאית',
  [PaymentMethod.Bit]: 'ביט',
  [PaymentMethod.Card]: 'כרטיס אשראי',
};

export enum PaymentDirection {
  FromCustomer = 'from_customer',
  ToSupplier = 'to_supplier',
}

export interface ProductCategory {
  id: number;
  name: string;
}

export interface Season {
  id: number;
  categoryId: number;
  year: number;
  name: string;
  startDate: number;
  endDate: number;
  active: boolean;
}

export interface Supplier {
  id: number;
  name: string;
  phone?: string;
  email?: string;
  notes?: string | null;
  archivedAt?: number | null;
}

export interface UpdateSupplierInput {
  name?: string;
  phone?: string | null;
  email?: string | null;
}

export interface Product {
  id: number;
  categoryId: number;
  supplierId: number;
  name: string;
  species?: string;
  grade?: string;
  carryOver: boolean;
  basePrice: number;
  purchaseCost?: number | null;
  notes?: string | null;
  archivedAt?: number | null;
  /** Low-stock alert threshold in cartons: alert when available cartons <= threshold. 0 alerts only when sold out. */
  alertThreshold: number;
}

export interface ProductRow extends Product {
  supplierName: string;
}

export interface CreateProductInput {
  seasonId: number;
  supplierId: number;
  name: string;
  species?: string;
  grade?: string;
  carryOver?: boolean;
  basePrice: number;
  purchaseCost?: number | null;
  /** Low-stock alert threshold in cartons. Defaults to 0. */
  alertThreshold?: number;
}

export interface Box {
  id: number;
  seasonId: number;
  productId: number;
  goodsReceiptId: number;
  itemCount: number;
}

export interface GoodsReceipt {
  id: number;
  seasonId: number;
  supplierId: number;
  type: GoodsType;
  consignmentPercent?: number;
  receivedAt: number;
  unitCost?: number;
  /** Per-box purchase price; when set it replaces itemCount x unitCost. Never both. */
  boxPrice?: number;
}

export enum CustomerType {
  Synagogue = 'synagogue',
  Private = 'private',
  Reseller = 'reseller',
  Retailer = 'retailer',
  Other = 'other',
}

export const CUSTOMER_TYPE_LABELS: Record<CustomerType, string> = {
  [CustomerType.Synagogue]: 'בית כנסת',
  [CustomerType.Private]: 'לקוח פרטי',
  [CustomerType.Reseller]: 'משווק/חנות',
  [CustomerType.Retailer]: 'קמעונאי',
  [CustomerType.Other]: 'אחר',
};

export interface Customer {
  id: number;
  name: string;
  phone?: string;
  email?: string;
  type?: CustomerType;
  notes?: string | null;
  archivedAt?: number | null;
}

export interface UpdateCustomerInput {
  name?: string;
  phone?: string | null;
  email?: string | null;
  type?: CustomerType | null;
}

export interface ProductBuyer {
  customerId: number;
  customerName: string;
  boxes: number;
  quantity: number;
  amount: number;
}

export interface ProductBuyers {
  productId: number;
  productName: string;
  seasonName: string;
  totalQuantity: number;
  totalAmount: number;
  buyers: ProductBuyer[];
}

export interface CustomerWithBalance extends Customer {
  balance: number;
  pendingChecks: number;
}

/** Customer standing: the all-seasons account (same source as the old card balance) plus the selected season's order picture. */
export interface CustomerAccount {
  customerId: number;
  /** All non-draft orders of every season, delivered or still waiting. */
  ordersTotal: number;
  /** Cleared payments only; checks not yet cashed are in pendingChecks. */
  paid: number;
  /** ordersTotal - paid. Positive = still owed by the customer, negative = credit. */
  balance: number;
  pendingChecks: number;
  season: { waitingDeliveryTotal: number; deliveredTotal: number; total: number };
}

export interface CustomerSeasonReport {
  customerId: number;
  customerName: string;
  seasonName?: string;
  sales: SaleRow[];
  totalAmount: number;
  currentBalance: number;
}

export interface CreatePaymentInput {
  seasonId: number;
  customerId: number;
  method: PaymentMethod;
  amount: number;
  paidAt: number;
  dueDate?: number;
}

export interface CreateSupplierPaymentInput {
  dueDate?: number;
  seasonId: number;
  supplierId: number;
  method?: PaymentMethod;
  amount: number;
  paidAt: number;
}

export interface SupplierSettlement {
  regularPurchaseAmount?: number;
  consignmentOwedAmount?: number;
  supplierId: number;
  supplierName: string;
  phone?: string | null;
  email?: string | null;
  notes?: string | null;
  archivedAt?: number | null;
  soldAmount: number;
  owedAmount: number;
  paidAmount: number;
  balance: number;
  profit: number;
}

export interface PaymentRow {
  seasonId?: number | null;
  seasonName?: string;
  id: number;
  customerId: number;
  customerName: string;
  direction: PaymentDirection;
  partyName: string;
  /** Stable id of the other side: the customer's id, or the supplier's id for a supplier payment. */
  partyId: number;
  method: PaymentMethod;
  amount: number;
  paidAt: number;
  dueDate?: number;
  pending: boolean;
  dueReached: boolean;
  notes?: string | null;
}

export interface SaleLineInput {
  boxId: number;
  /** Per-unit price override. Never together with overrideBoxPrice. */
  overridePrice?: number;
  /** Per-box price override: covers the whole line (one row = one carton). Never together with overridePrice. */
  overrideBoxPrice?: number;
}

export interface CreateSaleInput {
  seasonId: number;
  customerId: number;
  mode: SaleMode;
  status?: OrderStatus;
  lines: SaleLineInput[];
}

export interface SaleRow {
  cancelledAt?: number;
  revision?: number;
  id: number;
  groupId: string;
  createdAt: number;
  customerName: string;
  productName: string;
  gradeLabel?: string;
  mode: SaleMode;
  status: OrderStatus;
  pickedUp: boolean;
  quantity: number;
  /** Effective per-unit price (overridePrice ?? basePrice); null when the line is priced per box. */
  unitPrice: number;
  /** Per-box price override; when set, lineTotal equals it. */
  overrideBoxPrice?: number | null;
  lineTotal: number;
  notes?: string | null;
}

export interface SaleGroupItem {
  productName: string;
  gradeLabel?: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface SaleGroupRow {
  cancelledAt?: number;
  revision?: number;
  groupId: string;
  /** Id of one sale row in the group, used for group-level actions such as notes. */
  id: number;
  createdAt: number;
  customerName: string;
  mode: SaleMode;
  status: OrderStatus;
  pickedUp: boolean;
  items: SaleGroupItem[];
  quantity: number;
  total: number;
  notes?: string | null;
}


export const SALE_MODE_LABELS: Record<SaleMode, string> = {
  [SaleMode.OnSpot]: 'במקום',
  [SaleMode.PreOrder]: 'הזמנה',
  [SaleMode.OnCredit]: 'בקרדיט',
};

export interface CreatedSale {
  linesSaved: number;
  total: number;
}

export interface CreateCustomerInput {
  name: string;
  phone?: string;
  email?: string;
  type?: CustomerType;
}

export interface CreateSupplierInput {
  name: string;
  phone?: string;
  email?: string;
}

export interface Sale {
  id: number;
  seasonId: number;
  customerId: number;
  mode: SaleMode;
  boxId: number;
  quantity: number;
  overridePrice?: number;
  overrideBoxPrice?: number;
  pickedUp?: boolean;
  createdAt: number;
}

export interface Payment {
  seasonId?: number | null;
  seasonName?: string;
  id: number;
  direction: PaymentDirection;
  customerId?: number;
  supplierId?: number;
  method: PaymentMethod;
  amount: number;
  paidAt: number;
  dueDate?: number;
}

export interface InventoryRow {
  boxId: number;
  productId?: number;
  productName: string;
  gradeLabel?: string;
  speciesLabel?: string;
  itemCount: number;
  unitPrice: number;
  lastPurchaseCost?: number | null;
  goodsType: GoodsType;
  supplierName: string;
}

export interface ProductAvailabilityRow {
  productId?: number;
  productName: string;
  supplierName?: string;
  gradeLabel?: string;
  speciesLabel?: string;
  physical: number;
  reserved: number;
  available: number;
}

/** One low-stock alert row for the regular app banner: mirrors the canonical
 * server-side LowStockRow (physical sellable cartons vs product threshold). */
export interface LowStockAlertRow {
  productName: string;
  speciesLabel?: string | null;
  gradeLabel?: string | null;
  availableBoxes: number;
  threshold: number;
}

export const MOISTURE_LABELS: Record<Moisture, string> = {
  [Moisture.Dry]: 'יבש',
  [Moisture.Wet]: 'רטוב',
};

export const SPECIES_LABELS: Record<Species, string> = {
  [Species.Etrog]: 'אתרוג',
  [Species.Lulav]: 'לולב',
  [Species.Hadas]: 'הדס',
  [Species.Aravah]: 'ערבה',
};

export const gradeLabel = (grade?: string | null): string | undefined => (grade ? ((GRADE_LABELS as Record<string, string>)[grade] ?? grade) : undefined);

export const speciesLabel = (species?: string | null): string | undefined => (species ? ((SPECIES_LABELS as Record<string, string>)[species] ?? species) : undefined);

export const GRADE_LABELS: Record<Grade, string> = {
  [Grade.Mehudar]: 'מהודר',
  [Grade.A]: 'א',
  [Grade.B]: 'ב',
  [Grade.Regular]: 'רגיל',
};

export const PURCHASE_STATUS_LABELS: Record<PurchaseStatus, string> = {
  [PurchaseStatus.Draft]: 'טיוטה',
  [PurchaseStatus.Active]: 'פעילה',
  [PurchaseStatus.Fulfilled]: 'הושלמה',
};

export enum PurchaseLineStatus {
  Pending = 'pending',
  Arrived = 'arrived',
  NotArriving = 'not_arriving',
}

export const PURCHASE_LINE_STATUS_LABELS: Record<PurchaseLineStatus, string> = {
  [PurchaseLineStatus.Pending]: 'ממתינה',
  [PurchaseLineStatus.Arrived]: 'הגיע',
  [PurchaseLineStatus.NotArriving]: 'לא יגיע',
};

export interface PurchaseLineRecord {
  id: number;
  productId: number;
  productName: string;
  gradeLabel?: string;
  boxCount: number;
  itemsPerBox: number;
  unitCost: number | null;
  /** Per-box purchase price; when set it replaces itemsPerBox x unitCost. Never both. */
  boxPrice: number | null;
  arrivedBoxCount: number;
  status: PurchaseLineStatus;
  arrivedAt: number | null;
  /** Date the user marked the remaining cartons as not arriving; null when never explicitly closed (including older rows). */
  remainderClosedAt: number | null;
}

export const GOODS_TYPE_LABELS: Record<GoodsType, string> = {
  [GoodsType.Regular]: 'רגיל',
  [GoodsType.Consignment]: 'קונסיגנציה',
};

export function effectivePrice(basePrice: number, overridePrice?: number): number {
  return overridePrice ?? basePrice;
}

export const MAX_SUPPLIER_CREDIT_DAYS = 90;

export interface PurchaseLineInput {
  productId: number;
  boxCount: number;
  itemsPerBox: number;
  /** Per-unit purchase cost. Never together with boxPrice. */
  unitCost?: number;
  /** Per-box purchase price (e.g. supplier quotes 100 for a 97-item box). Never together with unitCost. */
  boxPrice?: number;
}

export interface ArriveLineInput {
  expectedRevision: number;
  boxCount: number;
}

export interface CreatePurchaseInput {
  seasonId: number;
  supplierId: number;
  type: GoodsType;
  consignmentPercent?: number;
  status?: PurchaseStatus;
  lines: PurchaseLineInput[];
}

export interface PurchaseRecord {
  revision?: number;
  id: number;
  seasonId: number;
  supplierId: number;
  supplierName: string;
  type: GoodsType;
  status: PurchaseStatus;
  consignmentPercent: number | null;
  createdAt: number;
  activatedAt: number | null;
  fulfilledAt: number | null;
  lines: PurchaseLineRecord[];
  notes?: string | null;
}

export type ValidationResult<T> = { ok: true; value: T } | { ok: false; errors: string[] };

/** What will happen when the user confirms deleting a record, computed before the confirmation is shown. */
export interface DeletePreview {
  action: 'delete' | 'archive';
  info: string[];
}

export interface DeleteResult {
  archived: boolean;
}

export interface UpdateNotesInput {
  notes: string | null;
}

export interface ExpenseRow {
  id: number;
  seasonId: number;
  description: string;
  amount: number;
  spentAt: number;
  carriedFromId?: number;
  kind?: 'goods';
  purchaseId?: number;
  unitCost?: number;
  /** Per-box price basis of a goods expense; set instead of unitCost when the receipt is priced per box. */
  boxPrice?: number | null;
  itemCount?: number;
  /** Arrived boxes behind a goods expense (a per-box price multiplies by this). */
  boxCount?: number;
  notes?: string | null;
}

export interface UpdateGoodsCostInput {
  /** New per-unit cost; only for receipts on the unit-cost basis. */
  unitCost?: number;
  /** New per-box price; only for receipts on the per-box basis. */
  boxPrice?: number;
}

export interface UpdateExpenseInput {
  description?: string;
  amount?: number;
  spentAt?: number;
}

export interface CreateExpenseInput {
  seasonId: number;
  description: string;
  amount: number;
  spentAt: number;
}

export interface ExpenseCarryOverProposal {
  fromSeasonName?: string;
  items: { sourceId: number; description: string; amount: number; spentAt: number; proposedDate: number }[];
}

export interface ApproveCarryOverInput {
  seasonId: number;
  sourceIds: number[];
}

export interface ExpenseReminder {
  sourceId: number;
  description: string;
  amount: number;
  expectedDate: number;
  daysLeft: number;
}

export interface DueCheck {
  direction?: PaymentDirection;
  partyName?: string;
  id: number;
  customerName: string;
  amount: number;
  dueDate: number;
  daysLeft: number;
}

export interface SeasonSummary {
  unassignedPayments?: { receivedCount: number; receivedAmount: number; deliveredCount: number; deliveredAmount: number };
  paymentsReceived?: number;
  paymentsDelivered?: number;
  seasonId: number;
  revenue: number;
  goodsCost: number;
  consignmentOwed: number;
  expenses: number;
  profit: number;
  spoilageLoss: number;
}

export interface SummarySaleLine {
  id: number;
  date: number;
  customerName: string;
  productName: string;
  supplierName: string;
  quantity: number;
  unitPrice: number;
  amount: number;
  consignmentPercent: number | null;
  owedAmount: number;
}

export interface SummaryGoodsLine {
  receiptId: number;
  date: number;
  supplierName: string;
  productName: string;
  itemCount: number;
  unitCost: number;
  amount: number;
}

export interface SummaryExpenseLine {
  id: number;
  description: string;
  date: number;
  amount: number;
}

export interface SummaryBreakdown {
  payments?: PaymentRow[];
  sales: SummarySaleLine[];
  goods: SummaryGoodsLine[];
  spoilage: SummaryGoodsLine[];
  expenses: SummaryExpenseLine[];
}

export interface UpdateProductInput {
  name?: string;
  species?: string | null;
  grade?: string | null;
  carryOver?: boolean;
  basePrice?: number;
  purchaseCost?: number | null;
  /** Low-stock alert threshold in cartons. */
  alertThreshold?: number;
}

export interface ClosingItem {
  boxId: number;
  productName: string;
  gradeLabel?: string;
  supplierName: string;
  itemCount: number;
  goodsType: GoodsType;
  carryOver: boolean;
  action: ClosingAction;
  lossAmount: number;
}

export interface ClosingProposal {
  seasonId: number;
  seasonName: string;
  nextSeasonName: string;
  nextSeasonExists: boolean;
  items: ClosingItem[];
}

export interface ApproveClosingInput {
  seasonId: number;
  boxIds: number[];
}

export interface ClosingResult {
  kept: number;
  spoiled: number;
  discarded: number;
  spoilageLoss: number;
  nextSeasonName?: string;
}

export interface Credentials {
  email: string;
  password: string;
}

export type UserRole = 'admin' | 'user';

export interface UpdateProfileInput { name: string; }

export interface AuthUser {
  name: string | null;
  id: number;
  email: string;
  role: UserRole;
  /** True for admin-created users until they replace the temporary password. */
  mustChangePassword: boolean;
}

export interface ChangePasswordInput {
  currentPassword: string;
  newPassword: string;
}

export interface ForgotPasswordInput {
  email: string;
}

export interface ResetPasswordInput {
  token: string;
  newPassword: string;
}

export interface Category {
  id: number;
  name: string;
}

export interface CreateCategoryInput {
  name: string;
}

export interface CreateSeasonInput {
  categoryId: number;
  year: number;
  startDate: number;
  endDate: number;
}


export interface BusinessBackupData {
  categories: ProductCategory[];
  seasons: Season[];
  suppliers: Supplier[];
  products: Product[];
  goodsReceipts: GoodsReceipt[];
  boxes: Box[];
  customers: Customer[];
  sales: Sale[];
  cancelledOrders?: unknown[];
  payments: Payment[];
  expenses: ExpenseRow[];
}

export interface BusinessBackup {
  app: string;
  version: number;
  exportedAt: string;
  data: BusinessBackupData;
}

export function groupSaleRows(rows: SaleRow[]): SaleGroupRow[] {
  const groups = new Map<string, SaleGroupRow>();
  for (const row of rows) {
    const group = groups.get(row.groupId) ?? {
      groupId: row.groupId,
      revision: row.revision,
      id: row.id,
      createdAt: row.createdAt,
      cancelledAt: row.cancelledAt,
      customerName: row.customerName,
      mode: row.mode,
      status: row.status,
      pickedUp: true,
      items: [],
      quantity: 0,
      total: 0,
      notes: null,
    };
    group.id = Math.min(group.id, row.id);
    group.pickedUp = group.pickedUp && row.pickedUp;
    if (!group.notes && row.notes) group.notes = row.notes;
    group.quantity += row.quantity;
    group.total = roundToAgorot(group.total + row.lineTotal);
    const item = group.items.find((i) => i.productName === row.productName && i.gradeLabel === row.gradeLabel);
    if (item) {
      item.quantity += row.quantity;
      item.lineTotal = roundToAgorot(item.lineTotal + row.lineTotal);
      item.unitPrice = roundToAgorot(item.lineTotal / item.quantity);
    } else {
      group.items.push({ productName: row.productName, gradeLabel: row.gradeLabel, quantity: row.quantity, unitPrice: row.unitPrice, lineTotal: row.lineTotal });
    }
    groups.set(row.groupId, group);
  }
  return [...groups.values()];
}





export interface PartnerSeasonBalance {
  seasonId: number | null;
  seasonName: string;
  charges: number;
  paid: number;
  pendingChecks: number;
  balance: number;
  payments: PaymentRow[];
}
export interface PartnerSeasonAccount {
  balance: number;
  seasons: PartnerSeasonBalance[];
}

export interface UpdatePurchaseInput extends CreatePurchaseInput { expectedRevision: number; }
export interface UpdateOrderInput extends CreateSaleInput { expectedRevision: number; }
export interface OrderEditData { input: UpdateOrderInput; inventory: InventoryRow[]; }
