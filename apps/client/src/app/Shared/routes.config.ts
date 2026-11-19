import type { ComponentType } from 'react';
import type { Season } from '@seasonal-manager/shared-types';
import { ProductsPage } from '../Components/Product/ProductsPage';
import { OrdersPage } from '../Components/Sale/OrdersPage';
import { PurchasesPage } from '../Components/Purchase/PurchasesPage';
import { ExpensesPage } from '../Components/Expense/ExpensesPage';
import { SummaryPage } from '../Components/Summary/SummaryPage';
import { ClosingPage } from '../Components/Closing/ClosingPage';
import { SuppliersPage } from '../Components/Supplier/SuppliersPage';
import { PaymentsPage } from '../Components/Payment/PaymentsPage';
import { CustomersPage } from '../Components/Customer/CustomersPage';
import { InventoryPage } from '../Components/Inventory/InventoryPage';
import { PurchaseDocPage } from '../Components/Doc/PurchaseDocPage';
import { OrderDocPage } from '../Components/Doc/OrderDocPage';

type Id = number | string;

// Path helpers. With no argument they return the route pattern (":id"), with an id the concrete URL.
export const SEASON_PATH = '/';
export const INVENTORY_PATH = (id: Id = ':id') => `/season/${id}/inventory`;
export const SALES_PATH = (id: Id = ':id') => `/season/${id}/sales`;
export const ORDERS_PATH = (id: Id = ':id') => `/season/${id}/orders`;
export const ORDER_DOC_PATH = (seasonId: Id = ':id', groupId: Id = ':groupId') => `/season/${seasonId}/orders/${groupId}/doc`;
export const PURCHASES_PATH = (id: Id = ':id') => `/season/${id}/purchases`;
export const PURCHASE_DOC_PATH = (seasonId: Id = ':id', purchaseId: Id = ':purchaseId') => `/season/${seasonId}/purchases/${purchaseId}/doc`;
export const PRODUCTS_PATH = (id: Id = ':id') => `/season/${id}/products`;
export const CLOSING_PATH = (id: Id = ':id') => `/season/${id}/closing`;
export const SUMMARY_PATH = (id: Id = ':id') => `/season/${id}/summary`;
export const EXPENSES_PATH = (id: Id = ':id') => `/season/${id}/expenses`;
export const HISTORY_PATH = (id: Id = ':id') => `/season/${id}/history`;
export const HISTORY_SEASON_PATH = (id: Id = ':id', pastId: Id = ':pastId') => `/season/${id}/history/${pastId}`;
export const SUPPLIERS_PATH = '/suppliers';
export const PAYMENTS_PATH = '/payments';
export const CUSTOMERS_PATH = '/customers';

// One row per route. A row is a page (rendered by AppRoutes, with the selected season
// passed in when withSeason is true) or a redirect (target built from the season id).
export type AppRoute =
  | { path: string; page: ComponentType<{ season: Season }>; withSeason: true }
  | { path: string; page: ComponentType; withSeason: false }
  | { path: string; redirect: (seasonId: Id) => string };

export const appRoutes: AppRoute[] = [
  { path: SEASON_PATH, redirect: INVENTORY_PATH },
  { path: INVENTORY_PATH(), page: InventoryPage, withSeason: true },
  { path: '/season/:id/sale', redirect: SALES_PATH },
  { path: ORDERS_PATH(), page: OrdersPage, withSeason: true },
  { path: SALES_PATH(), redirect: ORDERS_PATH },
  { path: PURCHASES_PATH(), page: PurchasesPage, withSeason: true },
  { path: PURCHASE_DOC_PATH(), page: PurchaseDocPage, withSeason: true },
  { path: ORDER_DOC_PATH(), page: OrderDocPage, withSeason: true },
  { path: PRODUCTS_PATH(), page: ProductsPage, withSeason: true },
  { path: CLOSING_PATH(), page: ClosingPage, withSeason: true },
  { path: SUMMARY_PATH(), page: SummaryPage, withSeason: true },
  { path: EXPENSES_PATH(), page: ExpensesPage, withSeason: true },
  { path: SUPPLIERS_PATH, page: SuppliersPage, withSeason: false },
  { path: PAYMENTS_PATH, page: PaymentsPage, withSeason: false },
  { path: CUSTOMERS_PATH, page: CustomersPage, withSeason: true },
];
