import type { AnswerErrorCode } from '@kamito/shared';

export type AuthField = 'name' | 'email' | 'password' | 'token';

export interface AuthActionState {
  status: 'idle' | 'success' | 'error';
  message?: string;
  fieldErrors?: Partial<Record<AuthField, string>>;
  code?: 'EMAIL_NOT_VERIFIED' | 'INVALID_TOKEN';
  /** Registration form: the API refused answers; question id -> code. */
  answerErrors?: Record<string, AnswerErrorCode>;
}

export type AuthAction = (previous: AuthActionState, formData: FormData) => Promise<AuthActionState>;

export const IDLE_AUTH_STATE: AuthActionState = { status: 'idle' };
