import { Logger } from '@nestjs/common';
import { safeErrorSummary } from '@kamito/shared';

const libraryLog = new Logger('PublicAuthLibrary');

/**
 * Better Auth log sink. Library messages may interpolate emails, origins, tokens or raw database errors,
 * so only the level and a sanitized error summary are emitted (same approach as the admin instance).
 */
export const publicAuthLogger = {
  log(level: string, _message: string, ...args: unknown[]) {
    const safeLevel = level === 'error' || level === 'warn' || level === 'info' || level === 'debug' ? level : 'warn';
    const entry = { msg: 'public auth library event', level: safeLevel, err: safeErrorSummary(args.find((value) => typeof value === 'object' && value !== null)) };
    if (safeLevel === 'error') libraryLog.error(entry);
    else if (safeLevel === 'warn') libraryLog.warn(entry);
    else if (safeLevel === 'debug') libraryLog.debug(entry);
    else libraryLog.log(entry);
  },
};
