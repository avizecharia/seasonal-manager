import { Season } from '@seasonal-manager/shared-types';
import { useOrders } from '../Control/Sale.controll';
import { OrderTable } from './OrderTable';

export function OrdersPage({ season }: { season: Season }) {
  const { orders, error, actionError, markPickedUp } = useOrders(season.id);
  return (
    <section>
      <h2>הזמנות - {season.name}</h2>
      {error && <div className="status error">שגיאה בטעינת ההזמנות</div>}
      {actionError && <div className="status error" role="alert">לא הצלחנו לסמן את ההזמנה כנאספה</div>}
      {!error && orders === null && <div className="status">טוען...</div>}
      {orders && <OrderTable orders={orders} onPickedUp={markPickedUp} />}
    </section>
  );
}
