import type { SetURLSearchParams } from 'react-router';

/**
 * Change the `?step=` / `?theme=` params of the page URL. It starts from the live address, not from the `current` the
 * router hands to the updater: that one is the params of an earlier render, so a theme toggle right after a step press
 * (or the reverse) would drop the other param.
 */
export function updateRevealParams(setParams: SetURLSearchParams, change: (params: URLSearchParams) => void): void {
  setParams(() => {
    const copy = new URLSearchParams(window.location.search);
    change(copy);
    return copy;
  }, { replace: true });
}
