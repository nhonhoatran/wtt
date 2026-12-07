import type { PrismaClient } from '@kamito/db';
import { resolveAppSetting, type AppSettingDefinition } from '@kamito/shared';
import type { z } from 'zod';

export async function readSetting<T extends z.ZodType>(prisma: PrismaClient, def: AppSettingDefinition<T>): Promise<z.infer<T>> {
  const row = await prisma.appSetting.findUnique({ where: { key: def.key } });
  return resolveAppSetting(def, row?.value);
}

type SettingValues<D extends readonly AppSettingDefinition[]> = { [K in keyof D]: D[K] extends AppSettingDefinition<infer T> ? z.infer<T> : never };

/** Several settings in one query; values resolve exactly like readSetting and keep the order of `defs`. */
export async function readSettings<const D extends readonly AppSettingDefinition[]>(prisma: Pick<PrismaClient, 'appSetting'>, defs: D): Promise<SettingValues<D>> {
  const rows = await prisma.appSetting.findMany({ where: { key: { in: defs.map((def) => def.key) } } });
  const byKey = new Map(rows.map((row) => [row.key, row.value]));
  return defs.map((def) => resolveAppSetting(def, byKey.get(def.key))) as SettingValues<D>;
}
