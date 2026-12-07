import { z } from 'zod';
import { defineAppSetting } from './app-setting-definition.js';

/** `HH:mm`, 24 hours. */
export const SESSION_PRESET_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const presetTime = z.string().trim().regex(SESSION_PRESET_TIME_PATTERN, 'Giờ không hợp lệ (định dạng HH:mm)');

const preset = (key: string, label: string, defaultValue: string) =>
  defineAppSetting({
    key,
    group: 'event',
    label,
    description: 'Giờ bắt đầu điền sẵn khi tạo nhanh buổi thi đấu. Chỉ điền sẵn, vẫn sửa được từng buổi.',
    schema: presetTime,
    defaultValue,
    editor: { kind: 'text', maxLength: 5 },
  });

/** Quick session creation presets and the live forecast switch (phase 04b). */
export const scheduleSettings = {
  scheduleLiveForecast: defineAppSetting({
    key: 'schedule.liveForecast',
    group: 'event',
    label: 'Hiện giờ dự kiến theo diễn biến thực tế',
    description:
      'Bật để bảng bàn, bảng TV, trang công khai và lịch của VĐV hiện thêm giờ dự kiến (trận trước kéo dài hoặc xong sớm). Giờ công bố không bao giờ tự đổi. Tắt: giữ nguyên như hiện tại.',
    schema: z.boolean(),
    defaultValue: false,
    editor: { kind: 'boolean' },
  }),
  scheduleSessionPresetMorning: preset('schedule.sessionPreset.morning', 'Giờ bắt đầu buổi Sáng', '07:30'),
  scheduleSessionPresetAfternoon: preset('schedule.sessionPreset.afternoon', 'Giờ bắt đầu buổi Chiều', '13:30'),
  scheduleSessionPresetEvening: preset('schedule.sessionPreset.evening', 'Giờ bắt đầu buổi Tối', '18:00'),
} as const;
