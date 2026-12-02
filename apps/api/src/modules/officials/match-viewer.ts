import type { UserRoleName } from '@kamito/shared';
import { getRequestContext } from '../../common/audit/request-context.js';

/** The signed-in user of the current request; null outside an authenticated request (worker, CLI, public routes). */
export function currentViewer(): { id: string; role: UserRoleName } | null {
  const context = getRequestContext();
  return context?.userId && context.role ? { id: context.userId, role: context.role } : null;
}
