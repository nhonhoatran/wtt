import { pickCopy } from '../../i18n/define-copy.ts';
import { DASHBOARD_COPY } from './dashboard-copy.ts';

/** Vietnamese names of the API's queue names (shared `QueueName`); an unknown queue shows its raw name. */
export const JOB_QUEUE_LABELS: Record<string, string> = {
  maintenance: 'Bảo trì định kỳ',
  media: 'Xử lý ảnh',
  import: 'Nhập Excel',
  revalidate: 'Làm mới trang công khai',
  ranking: 'Tính lại bảng xếp hạng',
  publishing: 'Đăng bài đã hẹn giờ',
  'public-mail': 'Gửi email tài khoản',
};

/** The queue name in the language in use now; an unknown queue shows its raw name. */
export const jobQueueLabel = (name: string): string => pickCopy(DASHBOARD_COPY).queueNames[name] ?? name;
