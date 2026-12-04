import { Inject } from '@nestjs/common';
import type { PaginatedResult, PaginationQueryShape } from '@kamito/shared';
import { PrismaService } from '../../modules/prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { fieldError } from '../validation/parse-body.js';
import { CommittedWriteRunner } from '../write/committed-write-runner.js';
import { type CatalogConfig, type CrudDelegate, notFound, type Tx, type UsageChecks } from './catalog-crud-types.js';
import { type CatalogLockMode, lockCatalogRow } from './catalog-row-lock.js';
import { lockDefault } from './default-flag.js';
import { assertNotInUse, defaultChangedConflict, isDefaultIndexViolation, isUniqueViolation, rethrowForeignKeyAsInUse } from './delete-guard.js';
import { prismaListQuery } from './prisma-list-query.js';

export { assertExists, notFound, type CatalogConfig, type CrudDelegate, type Tx, type UsageChecks } from './catalog-crud-types.js';

/** Shared create / update / delete / list flow for the admin catalogs; subclasses plug in validation and usage checks. */
export abstract class CatalogCrudService<Row extends { id: string }> {
  protected abstract readonly config: CatalogConfig;

  constructor(
    protected readonly prisma: PrismaService,
    protected readonly audit: AuditService,
  ) {}

  // Property injection keeps every subclass constructor unchanged; the committed-write module is global.
  @Inject(CommittedWriteRunner) private readonly writer!: CommittedWriteRunner;

  protected abstract delegate(db: Tx): CrudDelegate<Row>;

  /** Public cache tags a committed write invalidates; the default is none. `before` is null on create, `after` null on delete. */
  protected publicTags(_op: 'create' | 'update' | 'delete', _before: Row | null, _after: Row | null): Promise<string[]> | string[] {
    return [];
  }

  /** Sub-events to queue for ranking recompute after an update commits (read in the transaction; the runner marks them dirty and queues them). Default: none. */
  protected rankingTargets(_tx: Tx, _before: Row, _after: Row): Promise<string[]> | string[] {
    return [];
  }

  /** Validates cross-field rules and returns the Prisma data to write. `existing` is null on create. */
  protected prepare(_tx: Tx, input: object, _existing: Row | null): Promise<Record<string, unknown>> | Record<string, unknown> {
    return { ...input };
  }

  /** Row counts that block deletion, keyed by the name shown to the UI. */
  protected usage(_tx: Tx, _row: Row): UsageChecks {
    return {};
  }

  protected assertDeletable(_row: Row): void {}

  protected toView(row: Row): unknown {
    return row;
  }

  async list(query: PaginationQueryShape): Promise<PaginatedResult<unknown>> {
    const page = await prismaListQuery(this.prisma, this.delegate(this.prisma), query, this.config.listSpec, {
      include: this.config.include,
    });
    return { ...page, data: page.data.map((row) => this.toView(row)) };
  }

  async get(id: string): Promise<unknown> {
    const row = await this.delegate(this.prisma).findUnique({ where: { id }, include: this.config.include });
    if (!row) throw notFound(this.config.notFoundCode);
    return this.toView(row);
  }

  async create(input: object): Promise<unknown> {
    return this.withUniqueCheck(() => this.prisma.$transaction(async (tx) => (await this.createTx(tx, input)).view));
  }

  async update(id: string, input: object): Promise<unknown> {
    return this.withUniqueCheck(() => this.prisma.$transaction(async (tx) => (await this.updateTx(tx, id, input)).view));
  }

  async remove(id: string): Promise<{ id: string }> {
    try {
      await this.prisma.$transaction((tx) => this.removeTx(tx, id));
    } catch (error) {
      rethrowForeignKeyAsInUse(error);
    }
    return { id };
  }

  // The *Refreshed writes run through the committed-write runner: the pre-image is read under a row lock and tags are queued after commit.
  createRefreshed(input: object) {
    return this.withUniqueCheck(() =>
      this.writer.run(async (tx) => {
        const { view, after } = await this.createTx(tx, input);
        return { data: view, tags: () => this.publicTags('create', null, after) };
      }),
    );
  }

  updateRefreshed(id: string, input: object) {
    return this.withUniqueCheck(() =>
      this.writer.run(async (tx) => {
        const { view, before, after } = await this.updateTx(tx, id, input);
        return { data: view, tags: () => this.publicTags('update', before, after), rankingSubEventIds: await this.rankingTargets(tx, before, after) };
      }),
    );
  }

  async removeRefreshed(id: string) {
    try {
      return await this.writer.run(async (tx) => {
        const before = await this.removeTx(tx, id);
        return { data: { id }, tags: () => this.publicTags('delete', before, null) };
      });
    } catch (error) {
      return rethrowForeignKeyAsInUse(error);
    }
  }

  private async createTx(tx: Tx, input: object) {
    const data = await this.prepare(tx, input, null);
    const row = await this.delegate(tx).create({ data, include: this.config.include });
    const view = this.toView(row);
    await this.audit.record({ action: `${this.config.auditPrefix}.create`, entity: this.config.entity, entityId: row.id, after: view }, tx);
    return { view, after: row };
  }

  /** Takes the default lock (when configured), then the row lock, so `existing` is the version this write replaces. */
  private async lockAndRead(tx: Tx, id: string, mode: CatalogLockMode): Promise<Row> {
    if (this.config.defaultLockName) await lockDefault(tx, this.config.defaultLockName);
    await lockCatalogRow(tx, this.config.entity, id, mode);
    const existing = await this.delegate(tx).findUnique({ where: { id }, include: this.config.include });
    if (!existing) throw notFound(this.config.notFoundCode);
    return existing;
  }

  private async updateTx(tx: Tx, id: string, input: object) {
    const existing = await this.lockAndRead(tx, id, 'NO KEY UPDATE');
    const data = await this.prepare(tx, input, existing);
    const row = await this.delegate(tx).update({ where: { id }, data, include: this.config.include });
    const view = this.toView(row);
    const entry = { action: `${this.config.auditPrefix}.update`, entity: this.config.entity, entityId: id, before: this.toView(existing), after: view };
    await this.audit.record(entry, tx);
    return { view, before: existing, after: row };
  }

  /** Returns the deleted row (the pre-image for tags). */
  private async removeTx(tx: Tx, id: string): Promise<Row> {
    // FOR UPDATE: a concurrent insert of a child row (its FK takes KEY SHARE) finishes first, so the in-use check sees it.
    const existing = await this.lockAndRead(tx, id, 'UPDATE');
    this.assertDeletable(existing);
    await assertNotInUse(this.usage(tx, existing));
    await this.delegate(tx).delete({ where: { id } });
    await this.audit.record({ action: `${this.config.auditPrefix}.delete`, entity: this.config.entity, entityId: id, before: this.toView(existing) }, tx);
    return existing;
  }

  private async withUniqueCheck<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (error) {
      if (isDefaultIndexViolation(error)) throw defaultChangedConflict();
      if (this.config.uniqueField && isUniqueViolation(error)) {
        throw fieldError(this.config.uniqueField, 'Mã này đã tồn tại', 'DUPLICATE');
      }
      throw error;
    }
  }
}
