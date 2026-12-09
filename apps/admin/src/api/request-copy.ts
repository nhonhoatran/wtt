import { defineCopy, pickCopy } from '../i18n/define-copy.ts';

/** Texts of failed or saved writes, built outside React, so callers read them with `pickCopy`. (Transport failure texts live in `http-client.ts`.) */
export const REQUEST_COPY = defineCopy({
  vi: {
    fallback: 'Không thực hiện được',
    landed: 'Đã lưu',
  },
  en: {
    fallback: 'Could not complete this',
    landed: 'Saved',
  },
});

export const requestText = () => pickCopy(REQUEST_COPY);
