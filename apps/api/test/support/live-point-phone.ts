import { randomUUID } from 'node:crypto';
import type { Response } from 'supertest';
import type { AdminLiveState } from '@kamito/shared';
import type { AuthTestKit } from './auth-test-kit.js';
import { API } from './entries-fixtures.js';

export interface Tap {
  action: 'POINT' | 'UNDO' | 'SET';
  gameNo: number;
  side?: 1 | 2;
  score1?: number;
  score2?: number;
}

export const point = (gameNo: number, side: 1 | 2, times = 1): Tap[] => Array.from({ length: times }, () => ({ action: 'POINT', gameNo, side }));

/** A whole game: the loser's `lose` points first, then the winner's `target` points, so it ends exactly on the last tap. */
export const gameTo = (gameNo: number, side: 1 | 2, target: number, lose = 0): Tap[] => [...point(gameNo, side === 1 ? 2 : 1, lose), ...point(gameNo, side, target)];

/** One umpire phone: remembers the last seq it saw and numbers its items like the real client will. */
export class Phone {
  seq = 0;
  state?: AdminLiveState;

  constructor(
    private readonly kit: AuthTestKit,
    private readonly cookie: string,
    private readonly matchId: string,
  ) {}

  items(taps: Tap[], from = this.seq) {
    return taps.map((tap, i) => ({ clientKey: randomUUID(), expectedSeq: from + i, ...tap }));
  }

  send(taps: Tap[]): Promise<Response> {
    return this.sendItems(this.items(taps));
  }

  async sendItems(items: object[], cookie = this.cookie): Promise<Response> {
    const res = await this.kit.write('post', `${API}/matches/${this.matchId}/points`, cookie, { items });
    if (res.status === 200) this.adopt(res.body.data);
    else if (res.status === 409 && res.body.error?.state) this.adopt(res.body.error.state);
    return res;
  }

  async sync() {
    const res = await this.kit.get(`${API}/matches/${this.matchId}/live`, this.cookie).expect(200);
    this.adopt(res.body.data);
    return this.state!;
  }

  private adopt(state: AdminLiveState) {
    this.state = state;
    this.seq = state.lastSeq;
  }
}
