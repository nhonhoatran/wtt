import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { assertFreePorts, ready, startNode, stopProcess, waitFor } from './admin-full-flow-process.mjs';
import { createMobileBrowserRun } from './mobile-browser-contract.mjs';

const root = path.resolve(import.meta.dirname, '..');
if (process.argv.includes('--help')) {
  console.log('Usage: node [--env-file=<test-env>] scripts/mobile-browser.mjs');
  console.log('Migrate/seed an isolated local *_test DB first; set APP_ENV=test, QUEUE_PREFIX=kamito-tt:test and MIGRATE_CONFIRM_TARGET.');
} else {
  const run = createMobileBrowserRun(root, process.env);
  const requireMobile = createRequire(path.join(root, 'apps/mobile/package.json'));
  const requireApi = createRequire(path.join(root, 'apps/api/package.json'));
  const expo = path.join(path.dirname(requireMobile.resolve('expo/package.json')), 'bin/cli');
  const vitest = path.join(path.dirname(requireApi.resolve('vitest/package.json')), 'vitest.mjs');
  await assertFreePorts(run.ports);
  await mkdir(run.directory, { recursive: true });
  const interruption = new AbortController();
  const interrupt = () => interruption.abort(new Error('Mobile browser run interrupted'));
  process.once('SIGINT', interrupt); process.once('SIGTERM', interrupt);
  const processes = [];
  let failure;
  try {
    console.log(`Mobile browser: ${path.relative(root, run.directory)}`);
    const preview = startNode('preview', [expo, 'start', '--web', '--host', 'localhost', '--port', new URL(run.preview).port], {
      cwd: path.join(root, 'apps/mobile'), env: run.previewEnv, directory: run.directory,
    });
    processes.push(preview);
    await waitFor(() => ready(run.preview), [preview], 'Expo preview', 120_000, interruption.signal);
    interruption.signal.throwIfAborted();
    const browser = startNode('browser', [vitest, 'run', '--config', 'vitest.mobile-browser.config.ts'], {
      cwd: path.join(root, 'apps/api'), env: run.env, directory: run.directory,
    });
    processes.push(browser);
    let onAbort;
    const aborted = new Promise((resolve) => {
      onAbort = () => resolve({ interrupted: true });
      interruption.signal.addEventListener('abort', onAbort, { once: true });
    });
    try {
      const result = await Promise.race([browser.done, preview.done.then(() => ({ previewExited: true })), aborted,
        delay(10 * 60_000, { timedOut: true }, { ref: false })]);
      if (result.code !== 0 || result.logError || result.recordError)
        throw new Error('Mobile browser checks failed, timed out or were interrupted; inspect the owned logs');
    } finally { interruption.signal.removeEventListener('abort', onAbort); }
  } catch (error) {
    failure = error;
    process.exitCode = 1;
  } finally {
    // Groups include the fixture-owned Next/API/browser descendants even if their parent exits first.
    const cleanup = await Promise.allSettled([...processes].reverse().map(stopProcess));
    if (cleanup.some((item) => item.status === 'rejected')) {
      failure ??= new Error('Could not stop all owned mobile browser processes');
      process.exitCode = 1;
    }
    process.removeListener('SIGINT', interrupt); process.removeListener('SIGTERM', interrupt);
    const receipt = { status: failure ? 'fail' : 'pass', completedAt: new Date().toISOString(),
      runtime: { node: process.versions.node, platform: process.platform },
      database: run.target, site: run.site, preview: run.preview,
      actualBackend: true, nativeDevices: 'not tested',
      error: failure?.message ?? null, processes: processes.map((item) => item.result),
      cleanup: cleanup.map((item) => item.status) };
    await writeFile(path.join(run.directory, 'result.json'), JSON.stringify(receipt, null, 2));
    console.log(JSON.stringify({ status: receipt.status, directory: path.relative(root, run.directory), error: receipt.error }));
  }
}
