/** Time the storage phase of a receipt upload may take: inside the client's 5 s API_FETCH_TIMEOUT_MS, with room for the DB swap. */
export const RECEIPT_STORAGE_BUDGET_MS = 3_500;

export class StorageDeadlineError extends Error {
  constructor() {
    super('receipt storage did not answer in time');
    this.name = 'StorageDeadlineError';
  }
}

/**
 * Settles with `work`, or rejects with StorageDeadlineError once `ms` have passed. `work` is NOT cancelled: the caller decides what to
 * do with it (the receipt service deletes the object once it settles). The timer never keeps the process alive.
 */
export function withDeadline<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new StorageDeadlineError()), ms);
    timer.unref();
    work.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error: unknown) => { clearTimeout(timer); reject(error); },
    );
  });
}
