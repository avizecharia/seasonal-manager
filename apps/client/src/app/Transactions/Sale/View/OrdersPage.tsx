import { Season } from '@seasonal-manager/shared-types';
import { useOrders } from '../Control/Sale.controll';
import { OrderTable } from './OrderTable';
import { ORDER_DOC_PATH } from '../Route/Sale.route';

export function OrdersPage({ season }: { season: Season }) {
  const { orders, error, actionError, reload, markPickedUp, activate, cancel } = useOrders(season.id);
  return (
    <section>
      <h2>הזמנות - {season.name}</h2>
      {error && <div className="status error">שגיאה בטעינת ההזמנות</div>}
      {actionError && <div className="status error" role="alert">הפעולה על ההזמנה נכשלה</div>}
      {!error && orders === null && <div className="status">טוען...</div>}
      {orders && <OrderTable orders={orders} onPickedUp={markPickedUp} onActivate={activate} onCancel={cancel} docHref={(o) => ORDER_DOC_PATH(season.id, o.groupId)} onChanged={reload} />}
    </section>
  );
}

