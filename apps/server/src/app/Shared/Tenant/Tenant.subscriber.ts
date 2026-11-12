import { EntitySubscriberInterface, EventSubscriber, InsertEvent } from 'typeorm';
import { currentUserId } from './Tenant.helpers';

@EventSubscriber()
export class TenantSubscriber implements EntitySubscriberInterface {
  beforeInsert(event: InsertEvent<{ userId?: number }>) {
    const table = event.metadata.columns.some((c) => c.propertyName === 'userId');
    if (table && event.entity && !event.entity.userId) event.entity.userId = currentUserId();
  }
}
