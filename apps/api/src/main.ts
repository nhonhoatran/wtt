import 'reflect-metadata';
import { findPendingMigrations } from '@kamito/db';
import { safeErrorSummary } from '@kamito/shared';
import { createApiApp } from './bootstrap-app.js';
import { apiErrorReporter, initApiErrorTracking } from './common/error-tracking/api-error-tracking.js';
import { API_ENV, loadApiEnv } from './common/config/app-config.module.js';
import type { ApiEnv } from './common/config/env-schema.js';
import { PrismaService } from './modules/prisma/prisma.service.js';

async function bootstrap(): Promise<void> {
  // Fail fast with variable names (never values) before Nest starts wiring.
  await initApiErrorTracking(loadApiEnv());
  const app = await createApiApp();
  const env = app.get<ApiEnv>(API_ENV);

  const pending = await findPendingMigrations(app.get(PrismaService));
  if (pending.length > 0) {
    console.error(`Refusing to start: migrations not applied: ${pending.join(', ')}`);
    await app.close();
    process.exit(1);
  }

  await app.listen(env.API_PORT, '0.0.0.0');
}

bootstrap().catch(async (error: unknown) => {
  console.error(JSON.stringify({ msg: 'API startup failed', err: safeErrorSummary(error) }));
  apiErrorReporter.report(error, { route: 'startup' });
  await apiErrorReporter.flush(2000);
  process.exit(1);
});
