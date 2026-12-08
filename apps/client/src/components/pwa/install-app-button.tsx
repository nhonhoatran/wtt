'use client';

import { useEffect, useId, useState } from 'react';
import styles from './install-app-button.module.css';

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
}

type Copy = { install: string; helpIos: string; helpOther: string };

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

/** Footer button: native install prompt where the browser offers one, otherwise a one-line how-to. */
export function InstallAppButton({ copy }: { copy: Copy }) {
  const helpId = useId();
  const [ready, setReady] = useState(false);
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [ios, setIos] = useState(false);

  useEffect(() => {
    // Decided after hydration (browser-only facts), so the server markup never shifts.
    setReady(!isStandalone());
    setIos(isIos());
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallPromptEvent);
    };
    const onInstalled = () => { setReady(false); setPrompt(null); };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (!ready) return null;
  const onClick = () => {
    if (!prompt) { setHelpOpen((open) => !open); return; }
    prompt.prompt().catch(() => setHelpOpen(true)).finally(() => setPrompt(null));
  };
  return (
    <div className={styles.install}>
      <button type="button" className={styles.button} onClick={onClick} aria-expanded={helpOpen} aria-controls={helpId}>
        {copy.install}
      </button>
      <p id={helpId} role="note" className={styles.help} hidden={!helpOpen}>{ios ? copy.helpIos : copy.helpOther}</p>
    </div>
  );
}
