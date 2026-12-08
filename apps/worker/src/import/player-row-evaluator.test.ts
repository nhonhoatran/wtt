import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { cccdHash, parseIdentityKeys } from '@kamito/shared/player-identity-crypto';
import { CCCD_LEAK_PATTERN, type PlayerImportRawRow } from '@kamito/shared';
import type { PlayerImportContext } from './player-import-types.js';
import { PlayerRowEvaluator } from './player-row-evaluator.js';
import { buildPlayerIndex, type KnownPlayer } from './player-matcher.js';

const keys = parseIdentityKeys({ PLAYER_IDENTITY_ENC_KEYS: `1:${randomBytes(32).toString('base64')}`, PLAYER_IDENTITY_HMAC_KEY: randomBytes(32).toString('base64') })!;
const TODAY = new Date('2026-12-07T00:00:00Z');
const known = (id: string, code: string, name: string, extra: Partial<KnownPlayer> = {}): KnownPlayer => ({ id, code, fullName: name, normalizedName: name.toLowerCase(), gender: 'MALE', birthYear: 2005, club: null, birthDate: null, ...extra });
const A = known('pa', 'VTTF001', 'nguyen van a');
const B = known('pb', 'VTTF002', 'tran van b', { birthDate: new Date('2004-01-02T00:00:00Z'), birthYear: 2004 });

const context = (over: Partial<PlayerImportContext> = {}): PlayerImportContext => ({
  keys,
  index: buildPlayerIndex([A, B]),
  today: TODAY,
  identityByHash: new Map(),
  playersWithIdentity: new Set(),
  unitsByCode: new Map([['HANOI', 'u1']]),
  inactiveUnitCodes: new Set(['OLD']),
  openStints: new Map(),
  ...over,
});
const row = (extra: PlayerImportRawRow = {}): PlayerImportRawRow => ({ fullName: 'Le Thi C', gender: 'Nữ', birthDate: '15/03/2006', ...extra });
const CCCD = '001099123456';

describe('PlayerRowEvaluator', () => {
  it('creates a new profile and keeps plaintext out of row data', () => {
    const { row: evaluated, plan } = new PlayerRowEvaluator(context()).evaluate(2, row({ cccd: CCCD, phone: '0901234567', email: 'c@example.com', unitCode: 'hanoi' }));
    expect(evaluated.status).toBe('VALID');
    expect(evaluated.plannedAction).toBe('CREATE_PLAYER');
    const json = JSON.stringify(evaluated);
    expect(json).not.toMatch(CCCD_LEAK_PATTERN);
    for (const secret of ['0901234567', 'c@example.com', '2006-03-15', '15/03/2006']) expect(json).not.toContain(secret);
    expect(evaluated.data.cccdLast4).toBe('3456');
    expect(plan).toMatchObject({ playerId: null, birthDate: '2006-03-15', cccd: CCCD, unitId: 'u1' });
  });

  it('links by CCCD hit when the name matches, errors when it does not', () => {
    const hash = cccdHash(CCCD, keys.hmacKey);
    const ctx = context({ identityByHash: new Map([[hash, { playerId: 'pa', code: 'VTTF001', normalizedName: A.normalizedName }]]), playersWithIdentity: new Set(['pa']) });
    const ok = new PlayerRowEvaluator(ctx).evaluate(2, row({ fullName: 'Nguyen Van A', gender: 'Nam', birthDate: '01/01/2005', cccd: CCCD }));
    expect(ok.row.status).toBe('VALID');
    expect(ok.row.plannedAction).toBe('UPDATE_PLAYER');
    expect(ok.plan?.playerId).toBe('pa');
    const bad = new PlayerRowEvaluator(ctx).evaluate(2, row({ cccd: CCCD }));
    expect(bad.row.status).toBe('ERROR');
    expect(bad.row.messages[0]).toBe('CCCD đã thuộc VĐV mã VTTF001');
  });

  it('flags the same CCCD twice in one file on the later row', () => {
    const evaluator = new PlayerRowEvaluator(context());
    expect(evaluator.evaluate(2, row({ cccd: CCCD })).row.status).toBe('VALID');
    const second = evaluator.evaluate(3, row({ fullName: 'Pham D', cccd: CCCD }));
    expect(second.row.status).toBe('ERROR');
    expect(second.row.messages[0]).toContain('trùng với dòng 2');
  });

  it('refuses CCCD cells while the keys are not configured', () => {
    const { row: evaluated } = new PlayerRowEvaluator(context({ keys: null })).evaluate(2, row({ cccd: CCCD }));
    expect(evaluated.status).toBe('ERROR');
    expect(evaluated.messages).toContain('Chưa cấu hình mã hóa CCCD trên máy chủ');
    expect(new PlayerRowEvaluator(context({ keys: null })).evaluate(2, row()).row.status).toBe('VALID');
  });

  it('rejects malformed CCCD, birth date, phone and email without echoing them', () => {
    const { row: evaluated } = new PlayerRowEvaluator(context()).evaluate(2, row({ cccd: '12345', birthDate: '31/02/2005', phone: 'abc', email: 'nope' }));
    expect(evaluated.status).toBe('ERROR');
    expect(evaluated.messages).toHaveLength(4);
    expect(JSON.stringify(evaluated.messages)).not.toContain('12345');
  });

  it('rejects the template sample and all-same-digit CCCDs without echoing them', () => {
    for (const fake of ['000000000000', '000123456789', '777777777777']) {
      const { row: evaluated } = new PlayerRowEvaluator(context()).evaluate(2, row({ cccd: fake }));
      expect(evaluated.status).toBe('ERROR');
      expect(evaluated.messages).toEqual(['Số CCCD không hợp lệ (dòng mẫu hoặc số giả), hãy xóa hoặc sửa']);
      expect(evaluated.data.cccdHash).toBeNull();
    }
  });

  it('counts a new person created by an earlier batch of the same job as already seen', () => {
    const first = new PlayerRowEvaluator(context()).evaluate(2, row());
    const key = first.row.data.players[0]!.newPlayerKey!;
    const second = new PlayerRowEvaluator(context(), new Map([[key, 2]])).evaluate(3, row());
    expect(second.row.status).toBe('ERROR');
    expect(second.row.messages[0]).toContain('Trùng dòng 2 trong file');
  });

  it('links by code and enforces the fill-blanks policy', () => {
    const evaluator = new PlayerRowEvaluator(context({ openStints: new Map([['pb', { unitId: 'u9', unitName: 'CLB X' }]]) }));
    expect(evaluator.evaluate(2, row({ playerCode: 'VTTF001', fullName: 'Nguyen Van A', gender: 'Nam', birthDate: '09/09/2005' })).row.status).toBe('VALID');
    const date = evaluator.evaluate(3, row({ playerCode: 'VTTF002', fullName: 'Tran Van B', gender: 'Nam', birthDate: '03/01/2004' }));
    expect(date.row.messages[0]).toContain('Ngày sinh khác');
    const unit = evaluator.evaluate(4, row({ playerCode: 'VTTF002', fullName: 'Tran Van B', gender: 'Nam', birthDate: '02/01/2004', unitCode: 'HANOI' }));
    expect(unit.row.messages[0]).toBe('Đơn vị khác hệ thống (đang ở CLB X); đổi đơn vị trong hồ sơ');
  });

  it('refuses unknown or inactive units and a profile that already holds another CCCD', () => {
    const evaluator = new PlayerRowEvaluator(context({ playersWithIdentity: new Set(['pa']) }));
    expect(evaluator.evaluate(2, row({ unitCode: 'zzz' })).row.messages[0]).toContain('không có trong danh mục');
    expect(evaluator.evaluate(3, row({ unitCode: 'old' })).row.messages[0]).toContain('đã ngừng sử dụng');
    const other = evaluator.evaluate(4, row({ playerCode: 'VTTF001', fullName: 'Nguyen Van A', gender: 'Nam', birthDate: '01/01/2005', cccd: CCCD }));
    expect(other.row.messages[0]).toContain('đang có CCCD khác');
  });

  it('asks to confirm a same-name profile, but treats one holding another CCCD as a different person', () => {
    const sameName = { fullName: 'Nguyen Van A' };
    const unknownYear = () => context({ index: buildPlayerIndex([{ ...A, birthYear: null }, B]) });
    const ask = new PlayerRowEvaluator(unknownYear()).evaluate(2, row({ fullName: sameName.fullName, gender: 'Nam', birthDate: '01/01/2006' }));
    expect(ask.row.status).toBe('NEEDS_CONFIRM');
    expect(ask.row.candidates['1']).toEqual(['pa']);
    const decided = new PlayerRowEvaluator(unknownYear()).evaluate(2, row({ fullName: sameName.fullName, gender: 'Nam', birthDate: '01/01/2006' }), 'pa');
    expect(decided.row.status).toBe('VALID');
    expect(decided.plan?.playerId).toBe('pa');
    const distinct = new PlayerRowEvaluator(context({ playersWithIdentity: new Set(['pa']) })).evaluate(2, row({ fullName: sameName.fullName, gender: 'Nam', birthDate: '01/01/2006', cccd: CCCD }));
    expect(distinct.row.status).toBe('VALID');
    expect(distinct.row.plannedAction).toBe('CREATE_PLAYER');
  });

  it('flags a repeated new person without a CCCD', () => {
    const evaluator = new PlayerRowEvaluator(context());
    expect(evaluator.evaluate(2, row()).row.status).toBe('VALID');
    expect(evaluator.evaluate(3, row()).row.messages[0]).toContain('Trùng dòng 2');
  });
});
