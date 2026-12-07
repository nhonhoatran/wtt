import { HttpException } from '@nestjs/common';
import type { PublicAccountErrorCode } from '@kamito/shared';

/** Fixed generic copy per code: the client renders its own localised text, so no server message ever reaches a visitor. */
const ERRORS: Record<PublicAccountErrorCode, { status: number; message: string }> = {
  UNAUTHORIZED: { status: 401, message: 'Unauthorized' },
  PLAYER_NOT_OWNED: { status: 403, message: 'Player is not linked to this account' },
  PUBLIC_ACCOUNTS_CLOSED: { status: 403, message: 'Public accounts are closed' },
  SUB_EVENT_NOT_FOUND: { status: 404, message: 'Sub-event not found' },
  PLAYER_NOT_FOUND: { status: 404, message: 'Player not found' },
  EVENT_NOT_FOUND: { status: 404, message: 'Event not found' },
  REGISTRATION_NOT_FOUND: { status: 404, message: 'Registration not found' },
  PLAYER_UNAVAILABLE: { status: 409, message: 'Player is not available' },
  CLAIM_EXISTS: { status: 409, message: 'A pending request already exists' },
  CLAIM_LIMIT: { status: 409, message: 'Too many pending requests' },
  REGISTRATION_CLOSED: { status: 409, message: 'Registration is closed' },
  ALREADY_ENTERED: { status: 409, message: 'Already entered' },
  REGISTRATION_EXISTS: { status: 409, message: 'A pending registration already exists' },
  REGISTRATION_LIMIT: { status: 409, message: 'Too many pending registrations' },
  REGISTRATION_NOT_PENDING: { status: 409, message: 'Registration is not pending' },
  PAYMENT_UNAVAILABLE: { status: 409, message: 'Payment is not available' },
  PAYMENT_NOT_REQUIRED: { status: 409, message: 'No payment is required' },
  PAYMENT_NOT_AWAITING: { status: 409, message: 'Registration is not awaiting payment' },
  RECEIPT_INVALID: { status: 415, message: 'Receipt must be a JPEG, PNG or WebP image' },
  RECEIPT_TOO_LARGE: { status: 413, message: 'Receipt is too large' },
  RECEIPT_UPLOAD_UNAVAILABLE: { status: 503, message: 'Receipt upload is unavailable' },
  ENTRY_INELIGIBLE: { status: 422, message: 'Not eligible' },
  TEAM_REGISTRATION_UNSUPPORTED: { status: 422, message: 'Team sub-events take no online registration' },
  VALIDATION_FAILED: { status: 422, message: 'Invalid request' },
  RATE_LIMITED: { status: 429, message: 'Too many requests' },
  SERVICE_UNAVAILABLE: { status: 503, message: 'Service unavailable' },
};

/** The one way visitor endpoints raise a business error; `extra` is limited to structured, non-PII keys (e.g. `issues`). */
export function visitorError(code: PublicAccountErrorCode, extra?: Record<string, unknown>): HttpException {
  const { status, message } = ERRORS[code];
  return new HttpException({ code, message, ...extra }, status);
}

interface ErrorBody {
  code?: unknown;
  issues?: unknown;
  fields?: unknown;
}

function bodyOf(error: unknown): ErrorBody | null {
  if (!(error instanceof HttpException)) return null;
  const response = error.getResponse();
  return typeof response === 'object' && response !== null ? response : null;
}

/**
 * Re-throws an error raised by the admin eligibility path with everything but codes removed:
 * its messages carry partner names, birth years and ages that a visitor must never read.
 * Unknown errors are re-thrown untouched (500s keep their normal handling).
 */
export function rethrowEligibilityForVisitor(error: unknown): never {
  const body = bodyOf(error);
  switch (body?.code) {
    case 'ENTRY_INELIGIBLE': {
      const issues = Array.isArray(body.issues) ? (body.issues as { code?: unknown; year?: unknown }[]) : [];
      // The membership year is the event start year (public), so the visitor can be told which year to pay for.
      throw visitorError('ENTRY_INELIGIBLE', {
        issues: issues.filter((issue) => typeof issue.code === 'string').map((issue) => ({ code: issue.code, ...(issue.code === 'MEMBERSHIP_REQUIRED' && typeof issue.year === 'number' ? { year: issue.year } : {}) })),
      });
    }
    case 'ALREADY_ENTERED':
      throw visitorError('ALREADY_ENTERED');
    case 'PLAYER_MERGED':
      throw visitorError('PLAYER_UNAVAILABLE');
    case 'VALIDATION_FAILED':
      // loadPlayers reports unknown, merged and inactive players as a playerIds field error.
      if (body.fields && typeof body.fields === 'object' && 'playerIds' in body.fields) throw visitorError('PLAYER_UNAVAILABLE');
      throw visitorError('VALIDATION_FAILED');
    default:
      throw error;
  }
}
