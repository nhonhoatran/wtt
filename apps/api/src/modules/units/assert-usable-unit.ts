import { UnprocessableEntityException } from '@nestjs/common';
import type { Prisma } from '@kamito/db';

/** A unit may be newly assigned (entry, team, stint) only while it exists and is active; rows already pointing at it keep it. */
export async function assertUsableUnit(tx: Pick<Prisma.TransactionClient, 'unit'>, unitId: string, field = 'unitId'): Promise<void> {
  const unit = await tx.unit.findUnique({ where: { id: unitId }, select: { isActive: true } });
  if (!unit) throw new UnprocessableEntityException({ code: 'UNIT_NOT_FOUND', message: 'Không tìm thấy đơn vị', fields: { [field]: 'Không tìm thấy đơn vị' } });
  if (!unit.isActive) throw new UnprocessableEntityException({ code: 'UNIT_INACTIVE', message: 'Đơn vị đã ngừng sử dụng', fields: { [field]: 'Đơn vị đã ngừng sử dụng' } });
}
