import { z } from 'zod';

export const playerSearchQuery = z.object({
  q: z.string().trim().min(2, 'Nhập ít nhất 2 ký tự').max(100, 'Tối đa 100 ký tự'),
});

export const checkInBody = z.object({
  present: z.boolean({ message: 'Chọn trạng thái có mặt' }),
});
