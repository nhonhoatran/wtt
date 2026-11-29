import type { AccountNoticeEnqueueService } from '../../account-notices/account-notice-enqueue.service.js';
import type { PlayerClaimsQueryService } from './player-claims-query.service.js';

/** Response of a decision after commit: the claim row (wrapped with `extra` when given) plus warnings; queues the mail unless `notify` is false. */
export async function decisionResult<Extra extends object>(
  claims: PlayerClaimsQueryService,
  notices: AccountNoticeEnqueueService,
  id: string,
  options: { notify?: boolean; warnings?: string[]; extra?: Extra } = {},
) {
  const noticeWarnings = options.notify === false ? [] : await notices.enqueue('CLAIM', id);
  const warnings = [...(options.warnings ?? []), ...noticeWarnings];
  const claim = await claims.row(id);
  return { data: options.extra ? { claim, ...options.extra } : claim, ...(warnings.length > 0 && { warnings }) };
}
