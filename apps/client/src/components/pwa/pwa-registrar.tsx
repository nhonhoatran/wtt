'use client';

import { useEffect } from 'react';
// Side effect: starts capturing `beforeinstallprompt` as soon as the client bundle loads.
import './install-prompt-store';

const WORKER_URL = '/sw.js';
const CACHE_PREFIX = 'vttf-';
const UPDATE_INTERVAL_MS = 30 * 60 * 1000;

async function retire() {
  const registrations = await navigator.serviceWorker.getRegistrations();
  await Promise.all(registrations.filter((reg) => (reg.active ?? reg.waiting ?? reg.installing)?.scriptURL.endsWith(WORKER_URL)).map((reg) => reg.unregister()));
  if (typeof caches !== 'undefined') {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(CACHE_PREFIX)).map((key) => caches.delete(key)));
  }
}

/**
 * Keeps the browser's worker in step with the `site.pwa.enabled` switch. Renders nothing.
 * `unknown` (the API could not answer) does nothing, so an outage never removes installed workers.
 */
export function PwaRegistrar({ state }: { state: 'on' | 'off' | 'unknown' }) {
  useEffect(() => {
    if (state === 'unknown' || process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    if (state === 'off') {
      retire().catch((error: unknown) => console.warn('PWA cleanup failed', error));
      return;
    }
    let lastCheck = Date.now();
    let registration: ServiceWorkerRegistration | undefined;
    const checkForUpdate = () => {
      if (document.visibilityState !== 'visible' || !registration || Date.now() - lastCheck < UPDATE_INTERVAL_MS) return;
      lastCheck = Date.now();
      registration.update().catch(() => {});
    };
    navigator.serviceWorker
      .register(WORKER_URL, { scope: '/', updateViaCache: 'none' })
      .then((reg) => { registration = reg; })
      .catch((error: unknown) => console.warn('PWA registration failed', error));
    document.addEventListener('visibilitychange', checkForUpdate);
    return () => document.removeEventListener('visibilitychange', checkForUpdate);
  }, [state]);
  return null;
}
