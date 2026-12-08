import { useEffect, useRef } from 'react';

export const AUTOPLAY_SPEEDS = [2, 4, 6] as const;
export type AutoplaySpeed = (typeof AUTOPLAY_SPEEDS)[number];

/** Calls `tick` every `seconds` while `running`; stops (via `onStop`) when the tab is hidden. `tick` returns false at the end. */
export function useDrawRevealAutoplay(running: boolean, seconds: AutoplaySpeed, tick: () => boolean, onStop: () => void): void {
  const tickRef = useRef(tick);
  const stopRef = useRef(onStop);
  tickRef.current = tick;
  stopRef.current = onStop;
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => {
      if (!tickRef.current()) stopRef.current();
    }, seconds * 1000);
    const onHidden = () => document.hidden && stopRef.current();
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onHidden);
    };
  }, [running, seconds]);
}
