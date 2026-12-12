import type { vi } from './vi';
export { vi } from './vi';
export { en } from './en';
export type Copy = { [K in keyof typeof vi]: string };
