import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@kamito/db';
import type { OnlineRegistrationAdminErrorCode } from '@kamito/shared';

const conflict = (code: OnlineRegistrationAdminErrorCode, message: string) => new ConflictException({ code, message });

export const claimNotFound = () =>
  new NotFoundException({ code: 'CLAIM_NOT_FOUND' satisfies OnlineRegistrationAdminErrorCode, message: 'Không tìm thấy yêu cầu' });
export const claimNotPending = () => conflict('CLAIM_NOT_PENDING', 'Yêu cầu đã được xử lý');
export const claimNotApproved = () => conflict('CLAIM_NOT_APPROVED', 'Yêu cầu chưa được duyệt');
export const claimKindMismatch = () => conflict('CLAIM_KIND_MISMATCH', 'Thao tác không áp dụng cho loại yêu cầu này');
export const alreadyLinked = () => conflict('ALREADY_LINKED', 'Tài khoản này đã được liên kết với hồ sơ VĐV đó');
export const playerUnavailable = () => conflict('PLAYER_UNAVAILABLE', 'Hồ sơ VĐV đã bị vô hiệu hoặc gộp');

const APPROVED_INDEX = 'PlayerClaim_player_approved_key';

/** Prisma 7 + adapter-pg reports the violated index in meta.driverAdapterError.cause.constraint.index. */
function violatedIndex(error: Prisma.PrismaClientKnownRequestError): string | undefined {
  const meta = error.meta as { driverAdapterError?: { cause?: { constraint?: { index?: string } } }; target?: unknown } | undefined;
  return meta?.driverAdapterError?.cause?.constraint?.index ?? (typeof meta?.target === 'string' ? meta.target : undefined);
}

/** Maps the one-APPROVED-claim-per-player index to its business error; other errors pass through. */
export function mapClaimConflict(error: unknown): unknown {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002' && violatedIndex(error) === APPROVED_INDEX) {
    return conflict('PLAYER_ALREADY_CLAIMED', 'Hồ sơ VĐV này đã được liên kết với một tài khoản khác');
  }
  return error;
}
