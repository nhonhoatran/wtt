import { defineConfig } from 'vitest/config';
import base from './vitest.config.js';

// Explicit full-stack browser probe; never silently skipped by the normal API suite.
export default defineConfig({ ...base, test: { ...base.test, include: ['test/playwright/mobile-umpire.browser.ts'] } });
