import { z } from 'zod';
import { defineAppSetting } from './app-setting-definition.js';

export const officialsSettings = {
  exportUmpireColumn: defineAppSetting({
    key: 'exports.umpireColumn',
    group: 'event',
    label: 'Cột trọng tài trong file Excel lịch và kết quả',
    description: 'Bật để thêm cột "Trọng tài" (cột cuối) vào file Excel lịch thi đấu và kết quả. Tắt: giữ nguyên các cột như hiện tại.',
    schema: z.boolean(),
    defaultValue: false,
    editor: { kind: 'boolean' },
  }),
  liveRefuseTapsAfterFinish: defineAppSetting({
    key: 'liveScoring.refuseTapsAfterFinish',
    group: 'event',
    label: 'Không ghi thêm điểm sau khi bấm "Kết thúc trận"',
    description:
      'Bật (mặc định): điện thoại trọng tài không ghi thêm điểm khi trận đã được báo kết thúc (muốn đấu tiếp phải bấm "Hủy kết thúc"). Tắt: vẫn ghi điểm được sau khi bấm "Kết thúc trận".',
    schema: z.boolean(),
    defaultValue: true,
    editor: { kind: 'boolean' },
  }),
} as const;
