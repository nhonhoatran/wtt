import { useEffect, useRef } from 'react';

const FORWARD = new Set([' ', 'Enter', 'ArrowRight', 'PageDown']);
const BACK = new Set(['ArrowLeft', 'PageUp']);

/**
 * Presenter keys on one window listener: Space, Enter, right arrow and PageDown go on, left arrow and PageUp go back
 * (clickers send PageDown / PageUp). Inputs are left alone, and a focused button or link keeps Space / Enter for itself
 * so one press never steps twice.
 */
export function useDrawRevealKeys(onNext: () => void, onBack: () => void): void {
  // One listener for the whole page life: the handlers are read through refs so a quick key press never lands between two subscriptions.
  const handlers = useRef({ onNext, onBack });
  handlers.current = { onNext, onBack };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]') || [...document.querySelectorAll<HTMLElement>('.ant-modal-wrap')].some((wrap) => getComputedStyle(wrap).display !== 'none' && getComputedStyle(wrap).visibility !== 'hidden')) return;
      const forward = FORWARD.has(event.key);
      if (forward && (event.key === ' ' || event.key === 'Enter') && target?.closest('button, a')) return;
      if (!forward && !BACK.has(event.key)) return;
      event.preventDefault();
      (forward ? handlers.current.onNext : handlers.current.onBack)();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
