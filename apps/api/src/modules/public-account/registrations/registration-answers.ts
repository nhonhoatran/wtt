import { answerLimits, isSafeText, VN_PHONE, type AnswerErrorCode, type RegistrationAnswer, type RegistrationQuestion } from '@kamito/shared';

type RawAnswer = string | boolean | undefined;

const LINE_BREAKS_OR_TABS = /[\n\t]/g;

/** NFC first, so a decomposed Vietnamese string counts and stores like the composed one. A paragraph keeps line breaks and tabs; everything else is one line. */
function cleanText(value: string, multiline: boolean): string | null {
  const composed = value.normalize('NFC');
  const text = (multiline ? composed.replace(/\r\n?/g, '\n') : composed).trim();
  return isSafeText(multiline ? text.replace(LINE_BREAKS_OR_TABS, '') : text) ? text : null;
}

function checkOne(question: RegistrationQuestion, raw: RawAnswer): { value: string | boolean } | { error: AnswerErrorCode } | null {
  if (question.type === 'YES_NO') {
    if (raw !== undefined && typeof raw !== 'boolean') return { error: 'invalid' };
    if (raw === true) return { value: true };
    return question.required ? { error: 'required' } : { value: false };
  }
  if (raw !== undefined && typeof raw !== 'string') return { error: 'invalid' };
  const text = raw === undefined ? '' : cleanText(raw, question.type === 'PARAGRAPH');
  if (text === null) return { error: 'invalid' };
  if (text === '') return question.required ? { error: 'required' } : null;
  if (question.type === 'CHOICE') return question.options?.includes(text) ? { value: text } : { error: 'invalid' };
  if (question.type === 'PHONE') {
    const phone = text.replace(/[ .]/g, '');
    if (phone.length > answerLimits.PHONE) return { error: 'too_long' };
    return VN_PHONE.test(phone) ? { value: phone } : { error: 'invalid' };
  }
  return text.length > answerLimits[question.type] ? { error: 'too_long' } : { value: text };
}

/**
 * Checks the submitted answers against the event's current questions. Unknown ids are dropped; each kept answer carries the
 * label (and English label) it was given under. Error messages never echo the value (phone numbers, free text).
 */
export function validateAnswers(questions: readonly RegistrationQuestion[], submitted: Readonly<Record<string, string | boolean>> | undefined): { answers: RegistrationAnswer[]; errors: Record<string, AnswerErrorCode> } {
  const answers: RegistrationAnswer[] = [];
  const errors: Record<string, AnswerErrorCode> = {};
  for (const question of questions) {
    const raw = submitted && Object.hasOwn(submitted, question.id) ? submitted[question.id] : undefined;
    const result = checkOne(question, raw);
    if (!result) continue;
    if ('error' in result) errors[`answers.${question.id}`] = result.error;
    else answers.push({ questionId: question.id, label: question.label, ...(question.labelEn ? { labelEn: question.labelEn } : {}), type: question.type, value: result.value });
  }
  return { answers, errors };
}
