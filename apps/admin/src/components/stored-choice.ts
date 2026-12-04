import { useState } from 'react';

/** The remembered value for `key`, or undefined when nothing valid is stored or storage is blocked. `accept` drops stale values. */
export function readStoredChoice<T extends string = string>(key: string, accept?: (value: string) => value is T): T | undefined {
  try {
    const value = localStorage.getItem(key);
    if (value === null) return undefined;
    return accept ? (accept(value) ? value : undefined) : (value as T);
  } catch {
    return undefined;
  }
}

/** Remembers `value` (or forgets the key when it is empty). Blocked storage only means the choice is not remembered. */
export function writeStoredChoice(key: string, value: string | null | undefined): void {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    // Storage blocked: the choice just is not remembered.
  }
}

/** A filter or picker value remembered across visits; a stored value that `accept` rejects falls back to `fallback`. */
export function useStoredChoice<T extends string>(key: string, accept: (value: string) => value is T, fallback: T): [T, (next: T) => void] {
  const [choice, setChoice] = useState<T>(() => readStoredChoice(key, accept) ?? fallback);
  return [
    choice,
    (next) => {
      setChoice(next);
      writeStoredChoice(key, next);
    },
  ];
}
