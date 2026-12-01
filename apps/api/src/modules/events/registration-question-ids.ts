import { randomInt } from 'node:crypto';
import type { PrismaClient } from '@kamito/db';
import { toQuestions, type RegistrationQuestion, type RegistrationQuestionsInput } from '@kamito/shared';

const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
const ID_LENGTH = 8;

const newQuestionId = (taken: ReadonlySet<string>): string => {
  for (;;) {
    const id = Array.from({ length: ID_LENGTH }, () => ID_ALPHABET[randomInt(ID_ALPHABET.length)]).join('');
    if (!taken.has(id)) return id;
  }
};

/**
 * Canonical shape for storage. An id survives only when it was issued for this event (`issued`); anything else, including an id a
 * client made up or copied from another event, gets a fresh one. `labelEn` is always present so a re-save of the same list diffs as unchanged.
 */
export function assignQuestionIds(questions: RegistrationQuestionsInput, issued: ReadonlySet<string>): RegistrationQuestion[] {
  const taken = new Set<string>();
  const keep = questions.map((question) => (question.id && issued.has(question.id) && !taken.has(question.id) ? taken.add(question.id) && question.id : null));
  return questions.map((question, index) => {
    const id = keep[index] ?? newQuestionId(new Set([...taken, ...issued]));
    taken.add(id);
    return { id, label: question.label, labelEn: question.labelEn || null, type: question.type, required: question.required, ...(question.options && { options: question.options }) };
  });
}

/** Ids this event may reuse: those currently stored plus those that registrations already answered (a removed question that is asked again). */
export async function issuedQuestionIds(db: Pick<PrismaClient, '$queryRaw'>, eventId: string, storedQuestions: unknown): Promise<Set<string>> {
  const answered = await db.$queryRaw<{ id: string }[]>`
    SELECT DISTINCT item->>'questionId' AS id
    FROM "Registration" r
    JOIN "SubEvent" s ON s."id" = r."subEventId", jsonb_array_elements(r."answers") AS item
    WHERE s."eventId" = ${eventId} AND r."answers" IS NOT NULL`;
  return new Set([...toQuestions(storedQuestions).map((question) => question.id), ...answered.flatMap(({ id }) => (id ? [id] : []))]);
}
