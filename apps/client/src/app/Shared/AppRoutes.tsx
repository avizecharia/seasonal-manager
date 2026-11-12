import { Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { Season } from '@seasonal-manager/shared-types';
import { ProductsPage } from '../Product/View/ProductsPage';
import { PRODUCTS_PATH } from '../Product/Route/Product.route';
import { SaleForm } from '../Sale/View/SaleForm';
import { OrdersPage } from '../Sale/View/OrdersPage';
import { SalesPage } from '../Sale/View/SalesPage';
import { PurchasesPage } from '../GoodsReceipt/View/PurchasesPage';
import { ORDER_DOC_PATH, ORDERS_PATH, SALES_PATH, SALE_PATH } from '../Sale/Route/Sale.route';
import { ExpensesPage } from '../Expense/View/ExpensesPage';
import { EXPENSES_PATH } from '../Expense/Route/Expense.route';
import { SummaryPage } from '../Summary/View/SummaryPage';
import { SUMMARY_PATH } from '../Summary/Route/Summary.route';
import { ClosingPage } from '../Closing/View/ClosingPage';
import { CLOSING_PATH } from '../Closing/Route/Closing.route';
import { AlertsBanner } from './Components/AlertsBanner';
import { SuppliersPage } from '../Supplier/View/SuppliersPage';
import { SUPPLIERS_PATH } from '../Supplier/Route/Supplier.route';
import { PaymentsPage } from '../Payment/View/PaymentsPage';
import { PAYMENTS_PATH } from '../Payment/Route/Payment.route';
import { CustomersPage } from '../Customer/View/CustomersPage';
import { CUSTOMERS_PATH } from '../Customer/Route/Customer.route';
import { GoodsReceiptForm } from '../GoodsReceipt/View/GoodsReceiptForm';
import { InventoryPage } from '../Inventory/View/InventoryPage';
import { SeasonSelectView } from '../Season/View/SeasonSelect.view';
import { PurchaseDocPage } from '../Doc/View/PurchaseDocPage';
import { OrderDocPage } from '../Doc/View/OrderDocPage';
import { GOODS_RECEIPT_PATH, PURCHASE_DOC_PATH, PURCHASES_PATH } from '../GoodsReceipt/Route/GoodsReceipt.route';
import { INVENTORY_PATH } from '../Inventory/Route/Inventory.route';
import { SEASON_PATH } from '../Season/Route/Season.route';

export function AppRoutes({ season, onChoose, notice, onSaved, onSaleSaved }: {
  season: Season | null;
  onChoose: (s: Season) => void;
  notice: string;
  onSaved: (boxes: number) => void;
  onSaleSaved: (total: number) => void;
}) {
  const navigate = useNavigate();
  if (!season) {
    return (
      <Routes>
        <Route path="*" element={<SeasonSelectView onSelect={(s) => { onChoose(s); navigate(INVENTORY_PATH(s.id)); }} />} />
      </Routes>
    );
  }
  return (
    <>
      <AlertsBanner seasonId={season.id} />
      {notice && <div className="notice" role="status">{notice}</div>}
      <Routes>
        <Route path={SEASON_PATH} element={<Navigate to={INVENTORY_PATH(season.id)} replace />} />
        <Route path={INVENTORY_PATH()} element={<InventoryPage season={season} />} />
        <Route
          path={GOODS_RECEIPT_PATH()}
          element={<GoodsReceiptForm season={season} onSaved={(n) => { onSaved(n); navigate(INVENTORY_PATH(season.id)); }} />}
        />
        <Route path={SALE_PATH()} element={<SaleForm season={season} onSaved={(sale) => onSaleSaved(sale.total)} />} />
        <Route path={ORDERS_PATH()} element={<OrdersPage season={season} />} />
        <Route path={SALES_PATH()} element={<SalesPage season={season} />} />
        <Route path={PURCHASES_PATH()} element={<PurchasesPage season={season} />} />
        <Route path={PURCHASE_DOC_PATH()} element={<PurchaseDocPage season={season} />} />
        <Route path={ORDER_DOC_PATH()} element={<OrderDocPage season={season} />} />
        <Route path={PRODUCTS_PATH()} element={<ProductsPage season={season} />} />
        <Route path={CLOSING_PATH()} element={<ClosingPage season={season} />} />
        <Route path={SUMMARY_PATH()} element={<SummaryPage season={season} />} />
        <Route path={EXPENSES_PATH()} element={<ExpensesPage season={season} />} />
        <Route path={SUPPLIERS_PATH} element={<SuppliersPage />} />
        <Route path={PAYMENTS_PATH} element={<PaymentsPage />} />
        <Route path={CUSTOMERS_PATH} element={<CustomersPage season={season} />} />
        <Route path="*" element={<Navigate to={INVENTORY_PATH(season.id)} replace />} />
      </Routes>
    </>
  );
}

