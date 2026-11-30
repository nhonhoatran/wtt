/** Vietnamese names of the API's queue names (shared `QueueName`); an unknown queue shows its raw name. */
const JOB_QUEUE_LABELS: Record<string, string> = {
  maintenance: 'Bảo trì định kỳ',
  media: 'Xử lý ảnh',
  import: 'Nhập Excel',
  revalidate: 'Làm mới trang công khai',
  ranking: 'Tính lại bảng xếp hạng',
  publishing: 'Đăng bài đã hẹn giờ',
  'public-mail': 'Gửi email tài khoản',
};

export const jobQueueLabel = (name: string): string => JOB_QUEUE_LABELS[name] ?? name;
