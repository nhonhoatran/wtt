import { Logger } from '@nestjs/common';
import { toQuestions, type RegistrationQuestion } from '@kamito/shared';

const logger = new Logger('RegistrationQuestions');

/** Reads an event's stored questions item by item; a drifted item is skipped and one warning (event id and count, no content) is logged. */
export function readEventQuestions(eventId: string, stored: unknown): RegistrationQuestion[] {
  return toQuestions(stored, (dropped) => logger.warn(`event ${eventId}: ${dropped} stored registration question(s) ignored`));
}
