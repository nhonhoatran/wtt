'use server';

import { PUBLIC_AUTH_ROUTES, publicUpdateNameBody } from '@kamito/shared';
import type { AuthAction } from './auth-action-state';
import { runAuthAction } from './auth-action-runner';
import { formText } from './auth-form-fields';

export const updateNameAction: AuthAction = async (_previous, formData) => runAuthAction(formData, {
  route: PUBLIC_AUTH_ROUTES.me,
  method: 'PATCH',
  schema: publicUpdateNameBody,
  raw: (data) => ({ name: formText(data, 'name') }),
  forwardSession: true,
  onSuccess: (_response, { copy }) => ({ status: 'success', message: copy.account.saved }),
});
