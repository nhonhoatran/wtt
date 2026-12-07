import { z } from 'zod';
import { isSafeText } from '@kamito/shared';
import { parseMatchStream } from './match-stream-url.js';

export const STREAM_LABEL_MAX = 60;
export const STREAM_URL_MESSAGE = 'Chỉ nhận link YouTube, Facebook hoặc TikTok (https://)';

const emptyToNull = (value: unknown) => (typeof value === 'string' && value.trim() === '' ? null : value);

/** Empty string or null clears; a link must be https on an allowed host and is stored normalized. */
const streamUrl = z.preprocess(
  emptyToNull,
  z
    .string({ message: STREAM_URL_MESSAGE })
    .trim()
    .max(2048, STREAM_URL_MESSAGE)
    .transform((value, ctx) => {
      const parsed = parseMatchStream(value);
      if (!parsed) ctx.addIssue({ code: 'custom', message: STREAM_URL_MESSAGE });
      return parsed?.url ?? z.NEVER;
    })
    .nullable(),
);

const streamLabel = z.preprocess(
  emptyToNull,
  z
    .string({ message: 'Nhãn không hợp lệ' })
    .trim()
    .max(STREAM_LABEL_MAX, `Nhãn tối đa ${STREAM_LABEL_MAX} ký tự`)
    .refine(isSafeText, 'Chứa ký tự không hợp lệ')
    .nullable()
    .optional(),
);

export const setMatchStreamBody = z.object({ streamUrl, streamLabel });
export type SetMatchStreamBody = z.infer<typeof setMatchStreamBody>;
