/**
 * VietQR / NAPAS 247 payload (EMVCo merchant-presented QR), built offline: no account, amount or code ever leaves the server.
 * Layout: 00 version, 01 point of initiation, 38 consumer account (GUID, bank BIN + account, service), 53 currency,
 * 54 amount, 58 country, 62/08 transfer content, 63 CRC-16/CCITT-FALSE over everything before the CRC value.
 */

export interface VietQrInput {
  /** 6-digit bank identification number (NAPAS BIN). */
  bin: string;
  accountNumber: string;
  /** Whole VND, fixed in the QR. */
  amountVnd: number;
  /** Transfer content (the payment code); printable ASCII letters, digits and spaces. */
  content: string;
}

/** `12` = dynamic QR with a fixed amount (`11` = static). Sources disagree on bank-app behaviour: one constant to flip after the owner scan test. */
export const VIETQR_POINT_OF_INITIATION = '12';

const NAPAS_GUID = 'A000000727';
const SERVICE_ACCOUNT_TRANSFER = 'QRIBFTTA';
const CURRENCY_VND = '704';
const COUNTRY_VN = 'VN';
const CONTENT_MAX = 25;

function tlv(tag: string, value: string): string {
  if (value.length > 99) throw new RangeError(`tag ${tag} value too long`);
  return `${tag}${String(value.length).padStart(2, '0')}${value}`;
}

/** CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF, no reflection); 4 uppercase hex digits. */
export function crc16CcittFalse(text: string): string {
  let crc = 0xffff;
  for (let i = 0; i < text.length; i += 1) {
    const byte = text.charCodeAt(i);
    if (byte > 0x7f) throw new RangeError('CRC input must be ASCII');
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit += 1) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/** Throws RangeError on input a bank app would reject or misread. */
export function buildVietQrPayload({ bin, accountNumber, amountVnd, content }: VietQrInput): string {
  if (!/^\d{6}$/.test(bin)) throw new RangeError('bin must be 6 digits');
  if (!/^[0-9A-Z]{6,19}$/.test(accountNumber)) throw new RangeError('accountNumber must be 6-19 digits or capital letters');
  if (!Number.isSafeInteger(amountVnd) || amountVnd < 1 || amountVnd > 9_999_999_999_999) throw new RangeError('amountVnd must be a positive integer');
  if (!new RegExp(`^[A-Za-z0-9 ]{1,${CONTENT_MAX}}$`).test(content)) throw new RangeError(`content must be 1-${CONTENT_MAX} ASCII letters, digits or spaces`);

  const body =
    tlv('00', '01') +
    tlv('01', VIETQR_POINT_OF_INITIATION) +
    tlv('38', tlv('00', NAPAS_GUID) + tlv('01', tlv('00', bin) + tlv('01', accountNumber)) + tlv('02', SERVICE_ACCOUNT_TRANSFER)) +
    tlv('53', CURRENCY_VND) +
    tlv('54', String(amountVnd)) +
    tlv('58', COUNTRY_VN) +
    tlv('62', tlv('08', content)) +
    '6304';
  return body + crc16CcittFalse(body);
}
