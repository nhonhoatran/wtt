import { ADMIN_BACKGROUND_HEADER } from '@kamito/shared';
import type { Request } from 'express';

/** Admin polling (GET/HEAD with the marker header): read the session but do not extend its idle window. */
export function isBackgroundRead(req: Pick<Request, 'method' | 'headers'>): boolean {
  const method = req.method.toUpperCase();
  return (method === 'GET' || method === 'HEAD') && req.headers[ADMIN_BACKGROUND_HEADER] === '1';
}
