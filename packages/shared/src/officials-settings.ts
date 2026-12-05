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
} as const;
