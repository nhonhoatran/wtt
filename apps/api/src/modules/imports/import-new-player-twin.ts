import type { Prisma } from '@kamito/db';

interface PlayerSlot {
  action?: string;
  newPlayerKey?: string | null;
}

/**
 * Player-import rows that would each create the same new person (same name, gender and year, no CCCD) are one person in the file.
 * Returns the row number of another row of the job that already claims this new person, or null.
 * A row claims it when it is VALID and either plans CREATE_PLAYER or was decided NEW.
 */
export async function findNewPlayerTwin(tx: Prisma.TransactionClient, importJobId: string, rowNo: number, newPlayerKey: string): Promise<number | null> {
  const others = await tx.importRow.findMany({
    where: { importJobId, status: 'VALID', rowNo: { not: rowNo }, data: { path: ['players', '0', 'newPlayerKey'], equals: newPlayerKey } },
    select: { rowNo: true, data: true, decisions: true },
    orderBy: { rowNo: 'asc' },
  });
  for (const other of others) {
    const data = other.data as { cccdHash?: string | null; players?: PlayerSlot[] };
    if (data.cccdHash) continue;
    const slot = data.players?.[0];
    const decided = ((other.decisions ?? {}) as Record<string, string>)['1'];
    if (slot?.action === 'CREATE_PLAYER' || decided === 'NEW') return other.rowNo;
  }
  return null;
}

export const twinMessage = (firstRowNo: number) => `Trùng dòng ${firstRowNo} trong file (cùng họ tên, giới tính, năm sinh)`;
