import { Season } from '@seasonal-manager/shared-types';
import { useCustomerReport, useCustomers } from '../Control/Customer.controll';
import { CustomerForm } from './CustomerForm';
import { CustomerReportPanel } from './CustomerReportPanel';
import { CustomerTable } from './CustomerTable';

export function CustomersPage({ season }: { season: Season }) {
  const { customers, error, reload } = useCustomers();
  const customerReport = useCustomerReport(season.id);
  return (
    <section>
      <h2>לקוחות</h2>
      {error && <div className="status error">שגיאה בטעינת הלקוחות</div>}
      {!error && customers === null && <div className="status">טוען...</div>}
      {customers && <CustomerTable customers={customers} onReport={customerReport.open} />}
      {customerReport.isOpen && customerReport.error && <div className="status error">שגיאה בטעינת הדו"ח</div>}
      {customerReport.report && <CustomerReportPanel report={customerReport.report} onClose={customerReport.close} />}
      <CustomerForm onCreated={reload} />
    </section>
  );
}
