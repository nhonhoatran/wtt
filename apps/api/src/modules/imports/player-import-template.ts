import { GENDER_EXPORT_LABELS, PLAYER_IMPORT_COLUMNS, PLAYER_IMPORT_SAMPLE_ROW } from '@kamito/shared';
import type { Response } from 'express';
import { abortDownload, startWorkbook, styleHeader } from '../exports/xlsx-stream.js';

const SHEET_PLAYERS = 'Hồ sơ VĐV';
const SHEET_GUIDE = 'Hướng dẫn';
const GUIDE = [
  'HƯỚNG DẪN NHẬP HỒ SƠ VĐV (không gắn với giải đấu)',
  '1. Mỗi dòng ở sheet "Hồ sơ VĐV" là một VĐV. Dòng 2 là dòng mẫu (CCCD giả): hãy xóa hoặc ghi đè trước khi nhập.',
  '2. Bắt buộc: Họ tên, Giới tính (Nam / Nữ), Ngày sinh (dd/mm/yyyy).',
  '3. Số CCCD: đúng 12 chữ số (cho phép dấu cách, chấm, gạch). CMND 9 số không còn giá trị. Hệ thống lưu mã hóa và chỉ hiển thị dạng ••••••••1234.',
  '4. Mã VĐV: để trống nếu là VĐV mới. Có mã: hệ thống bổ sung các thông tin còn trống, không ghi đè thông tin đã có.',
  '5. CCCD đã có trong hệ thống: dòng được gắn vào hồ sơ đó (họ tên phải khớp). CCCD lặp lại trong file: dòng sau bị báo lỗi.',
  '6. Mã đơn vị: mã trong danh mục Đơn vị của Liên đoàn (không bắt buộc). Điện thoại, Email: không bắt buộc.',
  '7. Không đổi tên, thứ tự cột ở dòng đầu. Dòng trống được bỏ qua.',
];

/** Single-sheet template for the player-only import (kind PLAYERS): headers, one fake sample row and a short guide. */
export async function streamPlayerImportTemplate(res: Response): Promise<void> {
  const workbook = startWorkbook(res, 'mau-import-ho-so-vdv.xlsx');
  try {
    const sheet = workbook.addWorksheet(SHEET_PLAYERS, { views: [{ state: 'frozen', ySplit: 1 }] });
    sheet.columns = PLAYER_IMPORT_COLUMNS.map((column) => ({ key: column.key, width: column.width }));
    const header = sheet.addRow(PLAYER_IMPORT_COLUMNS.map((column) => column.header));
    styleHeader(header);
    header.commit();
    // CCCD stays text so Excel keeps leading zeros; the gender list mirrors the validator's labels.
    sheet.addRow(PLAYER_IMPORT_COLUMNS.map((column) => PLAYER_IMPORT_SAMPLE_ROW[column.key] ?? '')).commit();
    const genderCol = String.fromCharCode('A'.charCodeAt(0) + PLAYER_IMPORT_COLUMNS.findIndex((column) => column.key === 'gender'));
    // The streaming writer owns a dataValidations collection that the shared Worksheet typings omit.
    (sheet as unknown as { dataValidations: { add(address: string, validation: object): void } }).dataValidations.add(`${genderCol}2:${genderCol}5000`, {
      type: 'list', allowBlank: true, formulae: [`"${Object.values(GENDER_EXPORT_LABELS).join(',')}"`], showErrorMessage: true,
    });
    sheet.commit();
    const guide = workbook.addWorksheet(SHEET_GUIDE);
    guide.columns = [{ width: 120 }];
    for (const line of GUIDE) guide.addRow([line]).commit();
    guide.commit();
    await workbook.commit();
  } catch (error) {
    abortDownload(res, error);
  }
}
