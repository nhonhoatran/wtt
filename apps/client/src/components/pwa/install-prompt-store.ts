export interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
}

let saved: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

// Registered when this module loads (before hydration), so an early `beforeinstallprompt` is not missed.
// Only when the head carries the manifest link, i.e. the switch is on: with it off the browser keeps its own prompt.
if (typeof document !== 'undefined' && document.querySelector('link[rel="manifest"]')) {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    saved = event as InstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => { saved = null; notify(); });
}

export const getInstallPrompt = () => saved;
export const clearInstallPrompt = () => { saved = null; notify(); };
export function subscribeInstallPrompt(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
