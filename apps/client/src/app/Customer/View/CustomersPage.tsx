import { useState } from 'react';
import { CUSTOMER_TYPE_LABELS, CustomerType, Season } from '@seasonal-manager/shared-types';
import { ComboBox } from '../../Shared/Components/ui/combobox';
import { useCustomerPurchases, useCustomerReport, useCustomers } from '../Control/Customer.controll';
import { CUSTOMER_TYPES, filterByType } from '../Helpers/Customer.helpers';
import { CustomerForm } from './CustomerForm';
import { CustomerReportPanel } from './CustomerReportPanel';
import { CustomerTable } from './CustomerTable';

export function CustomersPage({ season }: { season: Season }) {
  const { customers, error, reload } = useCustomers();
  const customerReport = useCustomerReport(season.id);
  const purchases = useCustomerPurchases(season.id);
  const [typeFilter, setTypeFilter] = useState<CustomerType | ''>('');
  return (
    <section>
      <h2>לקוחות</h2>
      <ComboBox
        label="סינון לפי סוג"
        placeholder="כל הסוגים"
        items={CUSTOMER_TYPES}
        selectedKey={typeFilter}
        getKey={(t) => t.value}
        getLabel={(t) => CUSTOMER_TYPE_LABELS[t.value]}
        onSelect={(t) => setTypeFilter(t.value)}
        onClear={() => setTypeFilter('')}
      />
      {error && <div className="status error">שגיאה בטעינת הלקוחות</div>}
      {!error && customers === null && <div className="status">טוען...</div>}
      {customers && <CustomerTable customers={filterByType(customers, typeFilter)} onReport={customerReport.open} onPurchases={purchases.open} />}
      {purchases.isOpen && purchases.error && <div className="status error">שגיאה בטעינת הרכישות</div>}
      {purchases.report && <CustomerReportPanel report={purchases.report} onClose={purchases.close} />}
      {customerReport.isOpen && customerReport.error && <div className="status error">שגיאה בטעינת הדו"ח</div>}
      {customerReport.report && <CustomerReportPanel report={customerReport.report} onClose={customerReport.close} />}
      <CustomerForm onCreated={reload} />
    </section>
  );
}
