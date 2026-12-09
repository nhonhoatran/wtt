import { defineCopy, pickCopy } from '../i18n/define-copy.ts';

/** Texts of the HTTP layer: they are built outside React, so callers read them with `pickCopy`. */
export const REQUEST_COPY = defineCopy({
  vi: {
    timeout: 'Máy chủ không phản hồi kịp. Thao tác có thể đã được lưu, kiểm tra lại trước khi gửi lại.',
    network: 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.',
    fallback: 'Không thực hiện được',
    landed: 'Đã lưu',
  },
  en: {
    timeout: 'The server did not respond in time. The change may have been saved, so check before sending it again.',
    network: 'Could not reach the server. Check your connection and try again.',
    fallback: 'Could not complete this',
    landed: 'Saved',
  },
});

export const requestText = () => pickCopy(REQUEST_COPY);
