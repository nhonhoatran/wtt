import { useCallback, useState } from 'react';
import type { SetURLSearchParams } from 'react-router';
import { updateRevealParams } from './draw-reveal-url-params';
import { resolveTheme, type RevealTheme } from './draw-reveal-theme';

/**
 * Light / dark of this screen only. It starts from `?theme=` (a reload or a shared link keeps it), else from the saved
 * setting once the draw has loaded. A press of the toggle or `T` is mirrored to the URL and never written to the setting.
 */
export function useDrawRevealTheme(params: URLSearchParams, setParams: SetURLSearchParams, fromSetting: string | undefined): { theme: RevealTheme; toggle: () => void } {
  const [chosen, setChosen] = useState<RevealTheme | null>(null);
  const theme = chosen ?? resolveTheme(params.get('theme'), fromSetting);
  const toggle = useCallback(() => {
    const next: RevealTheme = theme === 'dark' ? 'light' : 'dark';
    setChosen(next);
    updateRevealParams(setParams, (copy) => copy.set('theme', next));
  }, [theme, setParams]);
  return { theme, toggle };
}
