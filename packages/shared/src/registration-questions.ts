import { z } from 'zod';
import { isSafeText, UNSAFE_TEXT_MESSAGE } from './safe-text.js';

export const REGISTRATION_QUESTION_TYPES = ['TEXT', 'PARAGRAPH', 'CHOICE', 'YES_NO', 'PHONE'] as const;
export type RegistrationQuestionType = (typeof REGISTRATION_QUESTION_TYPES)[number];

export const REGISTRATION_QUESTIONS_MAX = 10;
export const REGISTRATION_QUESTION_OPTIONS = { min: 2, max: 20 } as const;

/** Longest accepted answer per type; CHOICE is bounded by its option length, YES_NO is a boolean. */
export const answerLimits = { TEXT: 200, PARAGRAPH: 1000, PHONE: 15 } as const;

/** Applied after spaces and dots are removed. */
export const VN_PHONE = /^(0|\+84)\d{9,10}$/;

/** Limits of a question's own texts, shared with the organizer's editor. */
export const questionTextLimits = { label: 200, option: 100 } as const;

/** Shape of an id the API issued; the client uses it to pick ids out of a posted list. */
export const REGISTRATION_QUESTION_ID = /^[a-z0-9]{8}$/;

/** NFC first: an option typed decomposed must equal the composed answer a browser sends, and duplicates are judged on the stored form. */
const safeText = (max: number) => z.string().normalize('NFC').trim().max(max).refine(isSafeText, UNSAFE_TEXT_MESSAGE);

export const registrationQuestionSchema = z
  .object({
    id: z.string().regex(REGISTRATION_QUESTION_ID).optional(),
    label: safeText(questionTextLimits.label).min(1),
    labelEn: safeText(questionTextLimits.label).nullable().optional(),
    type: z.enum(REGISTRATION_QUESTION_TYPES),
    required: z.boolean(),
    options: z.array(safeText(questionTextLimits.option).min(1)).min(REGISTRATION_QUESTION_OPTIONS.min).max(REGISTRATION_QUESTION_OPTIONS.max).optional(),
  })
  .refine((question) => (question.type === 'CHOICE') === (question.options !== undefined), { path: ['options'], message: 'Options belong to CHOICE questions only' })
  .refine((question) => !question.options || new Set(question.options).size === question.options.length, { path: ['options'], message: 'Options must be distinct' });

/** Ids are optional on input (the API assigns them to new questions) but must not repeat. */
export const registrationQuestionsSchema = z
  .array(registrationQuestionSchema)
  .max(REGISTRATION_QUESTIONS_MAX)
  .refine((questions) => {
    const ids = questions.flatMap((question) => (question.id ? [question.id] : []));
    return new Set(ids).size === ids.length;
  }, 'Duplicate question id');

export type RegistrationQuestionsInput = z.infer<typeof registrationQuestionsSchema>;
export type RegistrationQuestion = z.infer<typeof registrationQuestionSchema> & { id: string };

/** Stored with the registration; `label` (and `labelEn` when the question had one) is the text at the time of answering. */
export interface RegistrationAnswer {
  questionId: string;
  label: string;
  labelEn?: string;
  type: RegistrationQuestionType;
  value: string | boolean;
}

/** Field error codes under `answers.<questionId>` (and `answers`); the only messages a client ever sees there. */
export const ANSWER_ERROR_CODES = ['required', 'too_long', 'invalid'] as const;
export type AnswerErrorCode = (typeof ANSWER_ERROR_CODES)[number];

/** Request body: question id -> raw value. Zod messages are the error codes, so no library text reaches a field. Unknown ids are dropped server-side. */
export const registrationAnswersBody = z
  .record(z.string().max(32, 'invalid'), z.union([z.string().max(answerLimits.PARAGRAPH, 'too_long'), z.boolean()], { error: 'invalid' }), { error: 'invalid' })
  .refine((answers) => Object.keys(answers).length <= REGISTRATION_QUESTIONS_MAX, 'too_long');
export type RegistrationAnswersBody = z.infer<typeof registrationAnswersBody>;

/**
 * Stored questions -> typed list, item by item: one drifted item never hides the others. `onDrop` gets the number of dropped items
 * (no content), so the caller can log a warning with its own context.
 */
export function toQuestions(value: unknown, onDrop?: (dropped: number) => void): RegistrationQuestion[] {
  const items: unknown[] = Array.isArray(value) ? value : [];
  const seen = new Set<string>();
  const kept: RegistrationQuestion[] = [];
  for (const item of items) {
    const parsed = registrationQuestionSchema.safeParse(item);
    if (!parsed.success || !parsed.data.id || seen.has(parsed.data.id)) continue;
    seen.add(parsed.data.id);
    kept.push(parsed.data as RegistrationQuestion);
  }
  const dropped = Array.isArray(value) ? items.length - kept.length : 1;
  if (dropped > 0) onDrop?.(dropped);
  return kept.slice(0, REGISTRATION_QUESTIONS_MAX);
}

/** Stored JSON -> typed answers; anything malformed is skipped rather than shown. */
export function toAnswers(value: unknown): RegistrationAnswer[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item): RegistrationAnswer[] => {
    if (!item || typeof item !== 'object') return [];
    const { questionId, label, labelEn, type, value: answer } = item as Record<string, unknown>;
    const known = REGISTRATION_QUESTION_TYPES.find((candidate) => candidate === type);
    if (typeof questionId !== 'string' || typeof label !== 'string' || !known || (typeof answer !== 'string' && typeof answer !== 'boolean')) return [];
    return [{ questionId, label, ...(typeof labelEn === 'string' ? { labelEn } : {}), type: known, value: answer }];
  });
}
