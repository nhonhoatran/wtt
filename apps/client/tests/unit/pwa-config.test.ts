import { describe, expect, it } from 'vitest';
import { getPwaState } from '../../src/lib/pwa/pwa-config';

const config = (pwa: { enabled: boolean; shortName: string } | undefined) => async () => ({ siteName: { vi: 'Tên', en: 'Name' }, pwa }) as never;

describe('getPwaState', () => {
  it('is on when the switch is on, carrying the short name and site name', async () => {
    expect(await getPwaState(config({ enabled: true, shortName: 'VTTF' }))).toEqual({ state: 'on', shortName: 'VTTF', siteName: { vi: 'Tên', en: 'Name' } });
  });

  it('is off when the switch is off', async () => {
    expect((await getPwaState(config({ enabled: false, shortName: '' }))).state).toBe('off');
  });

  it('is unknown when the API fails or sends no pwa block, so nothing gets unregistered', async () => {
    expect(await getPwaState(async () => { throw new Error('api down'); })).toEqual({ state: 'unknown' });
    expect(await getPwaState(config(undefined))).toEqual({ state: 'unknown' });
  });
});
