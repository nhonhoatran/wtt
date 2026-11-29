import { ConflictException, HttpException, UnprocessableEntityException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { fieldError } from '../../../common/validation/parse-body.js';
import { rethrowEligibilityForVisitor, visitorError } from './visitor-errors.js';

const SECRET = 'Nguyen Van Partner sinh 2001 tuoi 24';

function caught(fn: () => never): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error('did not throw');
}

const asHttp = (fn: () => never) => caught(fn) as HttpException;

describe('visitorError', () => {
  it('maps codes to the right HTTP status with a fixed message', () => {
    expect(visitorError('PLAYER_NOT_OWNED').getStatus()).toBe(403);
    expect(visitorError('SUB_EVENT_NOT_FOUND').getStatus()).toBe(404);
    expect(visitorError('CLAIM_EXISTS').getStatus()).toBe(409);
    expect(visitorError('ENTRY_INELIGIBLE').getStatus()).toBe(422);
    expect(visitorError('RATE_LIMITED').getStatus()).toBe(429);
    expect(visitorError('SERVICE_UNAVAILABLE').getStatus()).toBe(503);
    expect(visitorError('CLAIM_LIMIT').getResponse()).toEqual({ code: 'CLAIM_LIMIT', message: 'Too many pending requests' });
  });
});

describe('rethrowEligibilityForVisitor', () => {
  it('keeps only the issue codes of ENTRY_INELIGIBLE', () => {
    const error = new UnprocessableEntityException({
      code: 'ENTRY_INELIGIBLE',
      message: SECRET,
      issues: [
        { code: 'AGE_ABOVE', message: SECRET, playerId: 'p1', overridable: true },
        { code: 'GENDER', message: SECRET, overridable: false },
      ],
    });
    const out = asHttp(() => rethrowEligibilityForVisitor(error));
    expect(out.getStatus()).toBe(422);
    expect(out.getResponse()).toEqual({ code: 'ENTRY_INELIGIBLE', message: 'Not eligible', issues: [{ code: 'AGE_ABOVE' }, { code: 'GENDER' }] });
    expect(JSON.stringify(out.getResponse())).not.toContain('Partner');
    expect(JSON.stringify(out.getResponse())).not.toContain('p1');
  });

  it('drops message text of duplicate, merged and inactive-player errors', () => {
    const entered = asHttp(() => rethrowEligibilityForVisitor(new ConflictException({ code: 'ALREADY_ENTERED', message: SECRET })));
    expect(entered.getResponse()).toEqual({ code: 'ALREADY_ENTERED', message: 'Already entered' });
    const merged = asHttp(() => rethrowEligibilityForVisitor(new ConflictException({ code: 'PLAYER_MERGED', message: SECRET })));
    expect(merged.getResponse()).toMatchObject({ code: 'PLAYER_UNAVAILABLE' });
    const inactive = asHttp(() => rethrowEligibilityForVisitor(fieldError('playerIds', SECRET)));
    expect(inactive.getResponse()).toMatchObject({ code: 'PLAYER_UNAVAILABLE' });
    expect(inactive.getStatus()).toBe(409);
    const other = asHttp(() => rethrowEligibilityForVisitor(fieldError('seed', SECRET)));
    expect(other.getResponse()).toEqual({ code: 'VALIDATION_FAILED', message: 'Invalid request' });
    expect(JSON.stringify([entered, merged, inactive, other].map((e) => e.getResponse()))).not.toContain('Partner');
  });

  it('re-throws unknown errors untouched', () => {
    const boom = new Error('db down');
    expect(caught(() => rethrowEligibilityForVisitor(boom))).toBe(boom);
  });
});
