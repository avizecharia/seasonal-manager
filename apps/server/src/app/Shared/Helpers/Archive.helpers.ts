import { DeletePreview, DeleteResult } from '@seasonal-manager/shared-types';
import { EntityManager, EntityTarget, FindOptionsWhere, ObjectLiteral, QueryDeepPartialEntity } from 'typeorm';

export interface ArchiveLinkCount {
  count: number;
  info: string;
}

export interface ArchiveLinkCheck {
  entity: EntityTarget<ObjectLiteral>;
  where: FindOptionsWhere<ObjectLiteral>;
}

export function buildDeletePreview(linkCounts: ArchiveLinkCount[], deleteInfo: string, archiveInfo: string): DeletePreview {
  const info = linkCounts.filter(({ count }) => count > 0).map(({ count, info }) => info.replace('{count}', String(count)));
  return info.length
    ? { action: 'archive', info: [...info, archiveInfo] }
    : { action: 'delete', info: [deleteInfo] };
}

export async function deleteOrArchiveEntity<Entity extends ObjectLiteral>(
  manager: EntityManager,
  entity: EntityTarget<Entity>,
  id: number,
  userId: number,
  linkChecks: ArchiveLinkCheck[],
): Promise<DeleteResult | null> {
  const record = await manager.findOne(entity, {
    where: { id, userId } as unknown as FindOptionsWhere<Entity>,
    lock: { mode: 'pessimistic_write' },
  });
  if (!record) return null;

  const counts = await Promise.all(
    linkChecks.map(({ entity: linkEntity, where }) =>
      manager.count(linkEntity, { where: { ...where, userId } as FindOptionsWhere<ObjectLiteral> }),
    ),
  );
  if (counts.some((count) => count > 0)) {
    await manager.update(
      entity,
      { id, userId } as unknown as FindOptionsWhere<Entity>,
      { archivedAt: Date.now() } as unknown as QueryDeepPartialEntity<Entity>,
    );
    return { archived: true };
  }

  await manager.delete(entity, { id, userId } as unknown as FindOptionsWhere<Entity>);
  return { archived: false };
}
