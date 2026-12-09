import { getAdminLocale } from '../../i18n/admin-locale-store.ts';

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

export const JOB_QUEUE_LABELS_EN: Record<string, string> = {
  maintenance: 'Scheduled maintenance',
  media: 'Image processing',
  import: 'Excel import',
  revalidate: 'Public page refresh',
  ranking: 'Ranking recalculation',
  publishing: 'Scheduled publishing',
  'public-mail': 'Account emails',
};

/** The queue name in the language in use now; an unknown queue shows its raw name. */
export const jobQueueLabel = (name: string): string => (getAdminLocale() === 'en' ? JOB_QUEUE_LABELS_EN : JOB_QUEUE_LABELS)[name] ?? name;
