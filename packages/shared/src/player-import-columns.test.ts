import { describe, expect, it } from 'vitest';
import { PLAYER_IMPORT_COLUMNS } from './player-import-columns.js';

describe('PLAYER_IMPORT_COLUMNS', () => {
  it('keeps the agreed headers in order', () => {
    expect(PLAYER_IMPORT_COLUMNS.map((c) => c.header)).toEqual([
      'Mã VĐV', 'Họ tên', 'Giới tính', 'Ngày sinh', 'Số CCCD', 'Mã đơn vị', 'Điện thoại', 'Email',
    ]);
  });
  it('requires only name, gender and birth date', () => {
    const required = PLAYER_IMPORT_COLUMNS.filter((c) => !('optional' in c && c.optional)).map((c) => c.key);
    expect(required).toEqual(['fullName', 'gender', 'birthDate']);
  });
});
