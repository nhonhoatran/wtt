import type { ApiError } from './http-client';
import { requestText } from './request-copy.ts';

export type ApiProblemKind = 'offline' | 'timeout' | 'signed-out' | 'conflict' | 'invalid' | 'error';

export interface ApiProblem {
  kind: ApiProblemKind;
  code: string;
  text: string;
  error: unknown;
}

// Duck typing keeps this file free of transport imports, so unit tests load it without the transport.
function isApiError(error: unknown): error is ApiError {
  return error instanceof Error && typeof (error as Partial<ApiError>).statusCode === 'number' && typeof (error as Partial<ApiError>).code === 'string';
}

function kindOf(error: ApiError): ApiProblemKind {
  if (error.statusCode === 0) {
    if (error.code === 'NETWORK_ERROR') return 'offline';
    return error.code === 'TIMEOUT' ? 'timeout' : 'error';
  }
  if (error.statusCode === 401) return 'signed-out';
  if (error.statusCode === 409) return 'conflict';
  return error.statusCode === 400 || error.statusCode === 422 ? 'invalid' : 'error';
}

/** One shape for every failed call: what happened (`kind`), the API code and the sentence to show. `messages` maps API codes to screen copy. */
export function describeProblem(error: unknown, messages?: Record<string, string>): ApiProblem {
  if (!isApiError(error)) return { kind: 'error', code: 'UNKNOWN', text: requestText().fallback, error };
  return { kind: kindOf(error), code: error.code, text: messages?.[error.code] ?? error.message, error };
}
