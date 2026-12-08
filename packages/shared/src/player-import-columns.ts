import type { EntryImportColumn } from './import-columns.js';

/** Column order of the player-only import sheet (kind PLAYERS); the template and the validator share it. */
export const PLAYER_IMPORT_COLUMNS = [
  { key: 'playerCode', header: 'Mã VĐV', width: 12, optional: true },
  { key: 'fullName', header: 'Họ tên', width: 28 },
  { key: 'gender', header: 'Giới tính', width: 10 },
  { key: 'birthDate', header: 'Ngày sinh', width: 14 },
  { key: 'cccd', header: 'Số CCCD', width: 16, optional: true },
  { key: 'unitCode', header: 'Mã đơn vị', width: 12, optional: true },
  { key: 'phone', header: 'Điện thoại', width: 16, optional: true },
  { key: 'email', header: 'Email', width: 26, optional: true },
] as const satisfies readonly EntryImportColumn[];

export type PlayerImportColumnKey = (typeof PLAYER_IMPORT_COLUMNS)[number]['key'];
export type PlayerImportRawRow = Partial<Record<PlayerImportColumnKey, string>>;

/** Sample row of the template; the CCCD is an obviously fake placeholder. */
export const PLAYER_IMPORT_SAMPLE_ROW: PlayerImportRawRow = {
  playerCode: '',
  fullName: 'Nguyễn Văn A',
  gender: 'Nam',
  birthDate: '15/03/2005',
  cccd: '000000000000',
  unitCode: 'HANOI',
  phone: '0900000000',
  email: 'vdv@example.com',
};
