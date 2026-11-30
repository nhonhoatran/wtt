import { NotFoundException } from '@nestjs/common';
import type { Prisma } from '@kamito/db';
import { fieldError } from '../validation/parse-body.js';
import type { ListDelegate, ListSpec } from './prisma-list-query.js';

export type Tx = Prisma.TransactionClient;

/* eslint-disable @typescript-eslint/no-explicit-any -- structural slice of a Prisma model delegate; each concrete service passes its own typed model */
export interface CrudDelegate<Row> extends ListDelegate<Row> {
  findUnique(args: any): PromiseLike<Row | null>;
  create(args: any): PromiseLike<Row>;
  update(args: any): PromiseLike<Row>;
  delete(args: any): PromiseLike<Row>;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export interface CatalogConfig {
  /** Prisma model name, also the audit `entity` and the table that is row-locked. */
  entity: Prisma.ModelName;
  /** Audit actions become `<auditPrefix>.create|update|delete`. */
  auditPrefix: string;
  notFoundCode: string;
  listSpec: ListSpec;
  /** Field whose unique violation (P2002) is reported as a 422 field error. */
  uniqueField?: string;
  include?: unknown;
  /** Set for catalogs with a single default row: update and delete take this advisory lock before reading. */
  defaultLockName?: string;
}

export function notFound(code: string, message = 'Không tìm thấy dữ liệu'): NotFoundException {
  return new NotFoundException({ code, message });
}

export async function assertExists(count: PromiseLike<number>, field: string, message: string): Promise<void> {
  if ((await count) === 0) throw fieldError(field, message);
}

export type UsageChecks = Record<string, () => PromiseLike<number>>;
