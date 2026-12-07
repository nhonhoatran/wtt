import { CCCD_SAMPLE_MESSAGE, cleanPersonName, GENDER_IMPORT_VALUES, isPlausibleCccd, normalizeCccd, normalizePersonName, type PlayerImportRawRow } from '@kamito/shared';
import type { Gender } from './import-row-types.js';

const MAX_NAME = 120;
const MIN_BIRTH_YEAR = 1900;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^\+?[0-9][0-9\s.()-]{6,18}$/;
const DMY = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/;
const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Plaintext of one spreadsheet row: lives only in worker memory, never in ImportRow.data. */
export interface PlayerRowFields {
  code: string | null;
  fullName: string;
  gender: Gender | null;
  birthDate: string | null;
  birthYear: number | null;
  /** 12 digits, or null when the cell is blank or invalid. */
  cccd: string | null;
  cccdGiven: boolean;
  unitCode: string | null;
  phone: string | null;
  email: string | null;
}

/** dd/mm/yyyy (typed) or yyyy-mm-dd (Excel date cell) -> yyyy-mm-dd; null when it is not a real past date. */
export function parseBirthDate(text: string, today: Date): string | null {
  const dmy = DMY.exec(text);
  const iso = ISO.exec(text);
  const [y, m, d] = dmy ? [Number(dmy[3]), Number(dmy[2]), Number(dmy[1])] : iso ? [Number(iso[1]), Number(iso[2]), Number(iso[3])] : [0, 0, 0];
  if (!y) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  if (y < MIN_BIRTH_YEAR || date.getTime() > today.getTime()) return null;
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Structural validation of one row (no database); messages never repeat CCCD, birth date, phone or email. */
export function parsePlayerRow(raw: PlayerImportRawRow, today: Date): { fields: PlayerRowFields; errors: string[] } {
  const errors: string[] = [];
  const fullName = cleanPersonName(raw.fullName ?? '');
  if (!fullName && !raw.playerCode) errors.push('Thiếu họ tên');
  else if (fullName.length > MAX_NAME) errors.push(`Họ tên dài quá ${MAX_NAME} ký tự`);

  const genderText = (raw.gender ?? '').trim();
  const gender = genderText ? (GENDER_IMPORT_VALUES[normalizePersonName(genderText)] ?? null) : null;
  if (!genderText) errors.push('Thiếu giới tính');
  else if (!gender) errors.push('Giới tính không hợp lệ (Nam hoặc Nữ)');

  const birthText = (raw.birthDate ?? '').trim();
  const birthDate = birthText ? parseBirthDate(birthText, today) : null;
  if (!birthText) errors.push('Thiếu ngày sinh');
  else if (!birthDate) errors.push('Ngày sinh không hợp lệ (dd/mm/yyyy, không ở tương lai)');

  const cccdText = (raw.cccd ?? '').trim();
  const normalized = cccdText ? normalizeCccd(cccdText) : null;
  const cccd = normalized && isPlausibleCccd(normalized) ? normalized : null;
  if (cccdText && !normalized) errors.push('Số CCCD phải gồm đúng 12 chữ số (định dạng cột là Văn bản để giữ số 0 đầu)');
  else if (normalized && !cccd) errors.push(CCCD_SAMPLE_MESSAGE);

  const phoneText = (raw.phone ?? '').trim();
  if (phoneText && !PHONE.test(phoneText)) errors.push('Số điện thoại không hợp lệ');
  const emailText = (raw.email ?? '').trim();
  if (emailText && (emailText.length > 254 || !EMAIL.test(emailText))) errors.push('Email không hợp lệ');

  return {
    errors,
    fields: {
      code: (raw.playerCode ?? '').trim() || null,
      fullName,
      gender,
      birthDate,
      birthYear: birthDate ? Number(birthDate.slice(0, 4)) : null,
      cccd,
      cccdGiven: cccdText !== '',
      unitCode: (raw.unitCode ?? '').trim().toUpperCase() || null,
      phone: phoneText || null,
      email: emailText ? emailText.toLowerCase() : null,
    },
  };
}
