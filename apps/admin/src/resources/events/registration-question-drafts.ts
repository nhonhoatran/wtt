import {
  REGISTRATION_QUESTION_OPTIONS,
  UNSAFE_TEXT_MESSAGE,
  isSafeText,
  questionTextLimits,
  toQuestions,
  type RegistrationQuestionType,
} from '@kamito/shared';

/** One row of the "Câu hỏi đăng ký" editor (form state; the API body is built by `toQuestionsBody`). */
export interface RegistrationQuestionDraft {
  /** Client-only React key: the API id of a loaded row, a counter for a new one. Never sent. */
  key: string;
  /** As the API issued it, so stored answers stay mapped; new rows have none. */
  id?: string;
  label: string;
  /** Not edited here: kept while the Vietnamese label is as loaded, dropped when it changes (a stale English text would mislead). */
  labelEn?: string;
  savedLabel?: string;
  savedLabelEn?: string;
  type: RegistrationQuestionType;
  required: boolean;
  /** CHOICE options, one per line. */
  optionsText: string;
}

let newRows = 0;
export const newQuestionDraft = (): RegistrationQuestionDraft => ({ key: `new-${(newRows += 1)}`, label: '', type: 'TEXT', required: false, optionsText: '' });

const nfc = (text: string): string => text.normalize('NFC').trim();

/** Lines trimmed and composed (NFC), so the duplicate check and the stored options are what a browser later sends back. */
export const optionsOfText = (text: string): string[] => text.split('\n').map(nfc).filter(Boolean);

/** The Vietnamese label changed: the English one belonged to the old text, so it goes; typing the old text back restores it. */
export const withLabel = (draft: RegistrationQuestionDraft, label: string): RegistrationQuestionDraft => {
  const next: RegistrationQuestionDraft = { ...draft, label };
  delete next.labelEn;
  if (draft.savedLabelEn !== undefined && nfc(label) === draft.savedLabel) next.labelEn = draft.savedLabelEn;
  return next;
};

/** Stored questions (any JSON) -> editor rows; items the API would not accept are dropped, as the visitor form does. */
export const toQuestionDrafts = (stored: unknown): RegistrationQuestionDraft[] =>
  toQuestions(stored).map((question) => ({
    key: question.id,
    id: question.id,
    label: question.label,
    savedLabel: question.label,
    ...(question.labelEn ? { labelEn: question.labelEn, savedLabelEn: question.labelEn } : {}),
    type: question.type,
    required: question.required,
    optionsText: (question.options ?? []).join('\n'),
  }));

/** Editor rows -> request body: ids as kept, options only for CHOICE, no client-only fields. */
export const toQuestionsBody = (drafts: readonly RegistrationQuestionDraft[]) =>
  drafts.map((draft) => ({
    ...(draft.id ? { id: draft.id } : {}),
    label: nfc(draft.label),
    ...(draft.labelEn ? { labelEn: draft.labelEn } : {}),
    type: draft.type,
    required: draft.required,
    ...(draft.type === 'CHOICE' ? { options: optionsOfText(draft.optionsText) } : {}),
  }));

/** Whether a save has anything to say about the questions; an untouched list is left out so a save never overwrites another admin's edit. */
export const questionsChanged = (current: readonly RegistrationQuestionDraft[] | undefined, loaded?: readonly RegistrationQuestionDraft[]): boolean => {
  if (!current) return false;
  if (!loaded) return current.length > 0;
  return JSON.stringify(toQuestionsBody(current)) !== JSON.stringify(toQuestionsBody(loaded));
};

/** Why a row cannot be saved, in the words of the form; the API checks the same rules. */
export function questionError(draft: RegistrationQuestionDraft): string | null {
  const label = nfc(draft.label);
  if (!label) return 'Nhập nội dung câu hỏi';
  if (!isSafeText(label)) return UNSAFE_TEXT_MESSAGE;
  if (draft.type !== 'CHOICE') return null;
  const options = optionsOfText(draft.optionsText);
  const { min, max } = REGISTRATION_QUESTION_OPTIONS;
  if (options.length < min || options.length > max) return `Câu hỏi chọn một cần từ ${min} đến ${max} lựa chọn`;
  if (new Set(options).size !== options.length) return 'Các lựa chọn không được trùng nhau';
  if (options.some((option) => option.length > questionTextLimits.option)) return `Mỗi lựa chọn tối đa ${questionTextLimits.option} ký tự`;
  if (!options.every(isSafeText)) return UNSAFE_TEXT_MESSAGE;
  return null;
}

const QUESTION_ERROR_KEY = /^registrationQuestions(?:\.(\d+)(?:\..*)?)?$/;

/** API field errors under `registrationQuestions.<n>.…` as one list for the field: "Câu hỏi 2: …". Other keys are returned as they are. */
export function splitQuestionErrors(errors: Readonly<Record<string, string>>): { rest: [string, string][]; questions: string[] } {
  const rest: [string, string][] = [];
  const listed: { index: number; text: string }[] = [];
  for (const [key, text] of Object.entries(errors)) {
    const hit = QUESTION_ERROR_KEY.exec(key);
    if (!hit) rest.push([key, text]);
    else listed.push({ index: hit[1] === undefined ? -1 : Number(hit[1]), text: hit[1] === undefined ? text : `Câu hỏi ${Number(hit[1]) + 1}: ${text}` });
  }
  // Question order, whatever order the API listed them in; an error on the whole list comes first.
  return { rest, questions: listed.sort((a, b) => a.index - b.index).map((item) => item.text) };
}

/** API field errors -> form fields; the ones under `registrationQuestions.<n>` join into one list on the questions field. */
export function toFieldErrors(errors: Readonly<Record<string, string>>): { name: string; errors: string[] }[] {
  const { rest, questions } = splitQuestionErrors(errors);
  const fields = rest.map(([name, text]) => ({ name, errors: [text] }));
  return questions.length > 0 ? [...fields, { name: 'registrationQuestions', errors: questions }] : fields;
}
