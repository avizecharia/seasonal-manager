import { useCustomers } from '../Control/Customer.controll';
import { CustomerForm } from './CustomerForm';
import { CustomerTable } from './CustomerTable';

export function CustomersPage() {
  const { customers, error, reload } = useCustomers();
  return (
    <section>
      <h2>לקוחות</h2>
      {error && <div className="status error">שגיאה בטעינת הלקוחות</div>}
      {!error && customers === null && <div className="status">טוען...</div>}
      {customers && <CustomerTable customers={customers} />}
      <CustomerForm onCreated={reload} />
    </section>
  );
}
