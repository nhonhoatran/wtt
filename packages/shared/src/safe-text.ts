// Rejected: C0/C1 controls (NUL breaks Postgres TEXT and jsonb), bidi controls (a name shown to other people must not reorder text),
// ill-formed UTF-16 (a lone surrogate makes a jsonb insert fail with a 500) and the noncharacters U+FFFE/U+FFFF (they break xlsx XML).
// A regex rather than String.prototype.isWellFormed: this module also runs in browsers.
const UNSAFE_TEXT_CHARS =
  // eslint-disable-next-line no-control-regex -- the point is to detect control characters
  /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;

export const hasUnsafeTextChars = (value: string): boolean => UNSAFE_TEXT_CHARS.test(value);

/** Zod refine predicate: true when the text carries no control, bidi, noncharacter or lone-surrogate code unit. Use as `.refine(isSafeText, message)`. */
export const isSafeText = (value: string): boolean => !hasUnsafeTextChars(value);

/** The one message of the public forms; the client shows its own localised copy for the field. */
export const UNSAFE_TEXT_MESSAGE = 'Chứa ký tự không hợp lệ';
