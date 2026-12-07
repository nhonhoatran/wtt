import type { Prisma } from '@kamito/db';
import { ConflictException } from '@nestjs/common';
import type { LiveScoringMode } from '@kamito/shared';

type Tx = Prisma.TransactionClient;

/**
 * Reads the event switch with a shared row lock, so a concurrent switch (which takes the row FOR UPDATE and counts the
 * LIVE matches) either waits for this write or runs first and is seen by it. Always taken after the match lock.
 */
export async function readLiveScoringMode(tx: Tx, eventId: string): Promise<LiveScoringMode> {
  const rows = await tx.$queryRaw<{ mode: LiveScoringMode }[]>`SELECT "liveScoringMode"::text AS mode FROM "Event" WHERE "id" = ${eventId} FOR SHARE`;
  return rows[0]?.mode ?? 'GAME';
}

/** The switch moves only while no match is LIVE: a log and saved games that drift apart cannot be told which one is right. */
export async function assertModeSwitchable(tx: Tx, eventId: string): Promise<void> {
  await tx.$queryRaw`SELECT "id" FROM "Event" WHERE "id" = ${eventId} FOR UPDATE`;
  if ((await tx.match.count({ where: { eventId, status: 'LIVE' } })) > 0) {
    throw new ConflictException({ code: 'LIVE_SCORING_MODE_LOCKED', message: 'Đang có trận đấu diễn ra. Đổi cách chấm điểm sau khi các trận đó kết thúc' });
  }
}
