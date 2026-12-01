/** Admin order of sub-events: by `order`, then by code with numbers compared as numbers (MS-2 before MS-10), which SQL cannot do. */
export const compareSubEvents = (a: { order: number; code: string }, b: { order: number; code: string }): number =>
  a.order - b.order || a.code.localeCompare(b.code, undefined, { numeric: true });
