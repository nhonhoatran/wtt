'use server';

import { PAYMENT_RECEIPT_MAX_BYTES, PAYMENT_RECEIPT_TYPES, PUBLIC_ACCOUNT_ROUTES } from '@kamito/shared';
import { getDictionary } from '../../i18n/get-dictionary';
import { formText, type FormSchema } from '../public-auth/auth-form-fields';
import { runAuthAction } from '../public-auth/auth-action-runner';
import { accountTransport } from './account-action-transport';
import { cancelRegistrationSchema } from './account-form-fields';
import type { ReceiptUploadAction } from './account-action-types';
import { callPublicAccount } from './public-account-api';

const receiptFile = (data: FormData): File | null => {
  const value = data.get('receipt');
  return value instanceof File ? value : null;
};

/** The browser already downscaled the photo; this is the server-side re-check before the bytes are forwarded. */
const receiptSchema: FormSchema<{ file: File }> = {
  safeParse: (value) => {
    const { registrationId, file } = value as { registrationId: string; file: File | null };
    if (!cancelRegistrationSchema.safeParse({ registrationId }).success) return { success: false, error: { issues: [{ path: ['registrationId'] }] } };
    if (!file || file.size === 0 || !(PAYMENT_RECEIPT_TYPES as readonly string[]).includes(file.type)) return { success: false, error: { issues: [{ path: ['receipt'] }] } };
    if (file.size > PAYMENT_RECEIPT_MAX_BYTES) return { success: false, error: { issues: [{ path: ['receiptTooLarge'] }] } };
    return { success: true, data: { file } };
  },
};

export const uploadReceiptAction: ReceiptUploadAction = async (_previous, formData) => {
  const registrationId = formText(formData, 'registrationId');
  const path = PUBLIC_ACCOUNT_ROUTES.receipt(encodeURIComponent(registrationId));
  const transport = accountTransport(formData, path);
  return runAuthAction(formData, {
    ...transport,
    // The body is the image itself, not JSON: replace the runner's JSON call with a raw PUT.
    send: async (call) => {
      const file = receiptFile(formData);
      if (!file) throw new Error('receipt missing after validation');
      const bytes = new Uint8Array(await file.arrayBuffer());
      return callPublicAccount(path, {
        method: 'PUT', raw: { bytes, contentType: file.type }, ip: call.ip, sessionCookie: call.sessionCookie,
      });
    },
    schema: receiptSchema,
    raw: (data) => ({ registrationId: formText(data, 'registrationId'), file: receiptFile(data) }),
    onInvalid: (keys) => ({ status: 'error', message: transport.errorCopy(keys.includes('receiptTooLarge') ? 'RECEIPT_TOO_LARGE' : 'RECEIPT_INVALID') }),
    onSuccess: (_response, { locale }) => ({ status: 'success', message: getDictionary(locale).account.registrations.receipt.sent }),
  });
};
