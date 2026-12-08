import { useEffect, useRef } from 'react';

const FORWARD = new Set([' ', 'Enter', 'ArrowRight', 'PageDown']);
const BACK = new Set(['ArrowLeft', 'PageUp']);
/** Fields the presenter can type in; the radios inside the Segmented controls are not. */
const TEXT_FIELD = 'textarea, select, [contenteditable="true"], input:not([type="radio"]):not([type="checkbox"]):not([type="button"])';

const modalOpen = () => [...document.querySelectorAll<HTMLElement>('.ant-modal-wrap')].some((wrap) => getComputedStyle(wrap).display !== 'none' && getComputedStyle(wrap).visibility !== 'hidden');

/**
 * Presenter keys on one window listener: Space, Enter, right arrow and PageDown go on, left arrow and PageUp go back
 * (clickers send PageDown / PageUp). Inputs are left alone, and a focused button or link keeps Space / Enter for itself
 * so one press never steps twice. T flips Sáng / Tối (it still works with a Segmented radio focused, not in a text field).
 */
export function useDrawRevealKeys(onNext: () => void, onBack: () => void, onTheme: () => void): void {
  // One listener for the whole page life: the handlers are read through refs so a quick key press never lands between two subscriptions.
  const handlers = useRef({ onNext, onBack, onTheme });
  handlers.current = { onNext, onBack, onTheme };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target?.closest(`${TEXT_FIELD}, [role="dialog"]`) || modalOpen()) return;
      if (event.key === 't' || event.key === 'T') {
        event.preventDefault();
        // A held key repeats keydown; one press must flip once, or the projector strobes.
        if (!event.repeat) handlers.current.onTheme();
        return;
      }
      // Other keys keep the old rule: any input (radios included) is left alone.
      if (target?.closest('input')) return;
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
