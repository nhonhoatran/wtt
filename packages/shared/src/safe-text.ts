// C0/C1 controls (NUL breaks Postgres TEXT and jsonb) and bidi controls (a name shown to other people must not reorder text).
// eslint-disable-next-line no-control-regex -- the point is to detect control characters
const UNSAFE_TEXT_CHARS = /[\u0000-\u001f\u007f-\u009f‎‏‪-‮⁦-⁩]/;

export const hasUnsafeTextChars = (value: string): boolean => UNSAFE_TEXT_CHARS.test(value);

/** Zod refine predicate: true when the text carries no control or bidi character. Use as `.refine(isSafeText, message)`. */
export const isSafeText = (value: string): boolean => !hasUnsafeTextChars(value);

/** The one message of the public forms; the client shows its own localised copy for the field. */
export const UNSAFE_TEXT_MESSAGE = 'Chứa ký tự không hợp lệ';
