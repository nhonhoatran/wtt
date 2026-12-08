import type { ImportJob } from '@kamito/db';
import { z } from 'zod';

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const fileFields = {
  fileName: z.string().trim().min(1).max(255).regex(/\.xlsx$/i, 'Chỉ nhận file Excel .xlsx'),
  fileSize: z.number().int().positive(),
};

/** A missing kind means ENTRIES, so clients that predate player imports keep working unchanged. */
export const createImportBody = z.preprocess(
  (raw) => (raw && typeof raw === 'object' && !Array.isArray(raw) && (raw as { kind?: unknown }).kind === undefined ? { ...raw, kind: 'ENTRIES' } : raw),
  z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('ENTRIES'), eventId: z.string().uuid(), ...fileFields }),
    z.object({ kind: z.literal('PLAYERS'), ...fileFields }).strict(),
  ]),
);
export type CreateImportBody = z.infer<typeof createImportBody>;

export const decisionBody = z.object({
  slot: z.union([z.literal(1), z.literal(2)]),
  choice: z.union([z.literal('NEW'), z.string().uuid()]),
});
export type DecisionBody = z.infer<typeof decisionBody>;

export const commitBody = z.object({
  overrideReason: z.string().trim().min(5, 'Lý do tối thiểu 5 ký tự').max(500).optional(),
});
export type CommitBody = z.infer<typeof commitBody>;

export const templateQuery = z
  .object({ kind: z.enum(['ENTRIES', 'PLAYERS']).default('ENTRIES'), eventId: z.string().uuid().optional() })
  .refine((q) => q.kind === 'PLAYERS' || q.eventId !== undefined, { message: 'Thiếu eventId', path: ['eventId'] });

type JobWithEvent = ImportJob & { event: { id: string; name: string; slug: string } | null };

export function toImportView(job: JobWithEvent) {
  return {
    id: job.id,
    kind: job.kind,
    // Null for player-only imports (kind PLAYERS).
    eventId: job.eventId,
    event: job.event ? { id: job.event.id, name: job.event.name, slug: job.event.slug } : null,
    fileName: job.fileName,
    fileSize: job.fileSize,
    status: job.status,
    failureReason: job.failureReason,
    totalRows: job.totalRows,
    validRows: job.validRows,
    errorRows: job.errorRows,
    needsConfirmRows: job.needsConfirmRows,
    committedRows: job.committedRows,
    createdAt: job.createdAt,
    finishedAt: job.finishedAt,
    createdById: job.createdById,
  };
}
