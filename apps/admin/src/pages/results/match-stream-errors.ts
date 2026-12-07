export interface StreamFieldErrors {
  url?: string;
  label?: string;
  /** Failure that belongs to no field (a BYE, the network): shown once under the form. */
  general?: string;
}

/** Splits a failed save into the message of each input; 422 field messages win over the generic "Dữ liệu không hợp lệ". */
export function streamFieldErrors(problem: { text: string; error: unknown } | null): StreamFieldErrors {
  if (!problem) return {};
  const raw = (problem.error as { errors?: unknown } | null)?.errors;
  const fields = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const pick = (key: string) => (typeof fields[key] === 'string' && fields[key] ? (fields[key] as string) : undefined);
  const url = pick('streamUrl');
  const label = pick('streamLabel');
  return url || label ? { url, label } : { general: problem.text };
}
