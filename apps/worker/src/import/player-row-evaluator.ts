import { normalizePersonName, type PlayerImportRawRow } from '@kamito/shared';
import { cccdHash } from '@kamito/shared/player-identity-crypto';
import { parsePlayerRow, type PlayerRowFields } from './player-row-fields.js';
import type { EvaluatedPlayerRow, PlayerEvaluation, PlayerImportContext, PlayerRowAction, PlayerRowData } from './player-import-types.js';
import { buildPlayerIndex, matchPlayer, type KnownPlayer, type MatchResult } from './player-matcher.js';

const NO_KEYS = 'Chưa cấu hình mã hóa CCCD trên máy chủ';
const dateOnly = (value: Date) => value.toISOString().slice(0, 10);

interface Resolution {
  target: KnownPlayer | null;
  action: PlayerRowAction;
  newKey: string | null;
  candidates: string[];
}

/** Evaluates player-import rows in sheet order (pure: all database facts come from the context). */
export class PlayerRowEvaluator {
  private readonly seenHashes = new Map<string, number>();
  private readonly seenNewKeys: Map<string, number>;

  /** `seedNewKeys`: new-person keys (key -> row no) already created by earlier batches of the same job. */
  constructor(private readonly context: PlayerImportContext, seedNewKeys: Map<string, number> = new Map()) {
    this.seenNewKeys = new Map(seedNewKeys);
  }

  /** `decision`: the operator's choice for a NEEDS_CONFIRM row ('NEW' or a candidate player id). */
  evaluate(rowNo: number, raw: PlayerImportRawRow, decision?: string): PlayerEvaluation {
    const { context } = this;
    const { fields, errors } = parsePlayerRow(raw, context.today);
    const messages = [...errors];

    let hash: string | null = null;
    const last4 = fields.cccd ? fields.cccd.slice(-4) : null;
    if (fields.cccdGiven && !context.keys) messages.push(NO_KEYS);
    else if (fields.cccd && context.keys) {
      hash = cccdHash(fields.cccd, context.keys.hmacKey);
      const first = this.seenHashes.get(hash);
      if (first !== undefined) messages.push(`CCCD trùng với dòng ${first} trong file`);
      else this.seenHashes.set(hash, rowNo);
    }

    let unitId: string | null = null;
    if (fields.unitCode) {
      unitId = context.unitsByCode.get(fields.unitCode) ?? null;
      if (!unitId) messages.push(context.inactiveUnitCodes.has(fields.unitCode) ? `Mã đơn vị "${fields.unitCode}" đã ngừng sử dụng` : `Mã đơn vị "${fields.unitCode}" không có trong danh mục`);
    }

    let resolution: Resolution = { target: null, action: 'CREATE_PLAYER', newKey: null, candidates: [] };
    if (!errors.length) {
      resolution = this.resolve(fields, hash, decision, messages);
      if (resolution.target) this.checkLink(resolution.target, fields, hash, unitId, messages);
      else if (resolution.action === 'CREATE_PLAYER') this.checkNewDuplicate(rowNo, resolution.newKey, hash, messages);
    }

    const data: PlayerRowData = {
      code: fields.code,
      fullName: fields.fullName,
      gender: fields.gender,
      birthYear: fields.birthYear,
      unitCode: fields.unitCode,
      unitId,
      cccdLast4: last4,
      cccdHash: hash,
      players: [{ slot: 1, action: resolution.action, playerId: resolution.target?.id ?? null, playerCode: resolution.target?.code ?? null, newPlayerKey: resolution.newKey }],
    };
    const status = messages.length ? 'ERROR' : resolution.action === 'NEEDS_CONFIRM' && !decision ? 'NEEDS_CONFIRM' : 'VALID';
    const row: EvaluatedPlayerRow = {
      rowNo,
      status,
      plannedAction: resolution.target ? 'UPDATE_PLAYER' : 'CREATE_PLAYER',
      data,
      messages,
      candidates: status === 'NEEDS_CONFIRM' && resolution.candidates.length ? { '1': resolution.candidates } : {},
    };
    const plan = status === 'VALID' && fields.gender && fields.birthDate && fields.birthYear !== null
      ? { playerId: resolution.target?.id ?? null, fullName: fields.fullName, gender: fields.gender, birthDate: fields.birthDate, birthYear: fields.birthYear, phone: fields.phone, email: fields.email, cccd: fields.cccd, cccdHash: hash, unitId }
      : null;
    return { row, plan };
  }

  /** CCCD hit first, then code / name matching; a same-name profile that already holds another CCCD is a different person. */
  private resolve(fields: PlayerRowFields, hash: string | null, decision: string | undefined, messages: string[]): Resolution {
    const { context } = this;
    const input = { code: fields.code, fullName: fields.fullName, gender: fields.gender, birthYear: fields.birthYear };
    const holder = hash ? context.identityByHash.get(hash) : undefined;
    if (holder) {
      const known = context.index.byCode.get(holder.code.toUpperCase());
      if (!known) messages.push(`CCCD thuộc VĐV mã ${holder.code} đã ngừng hoạt động`);
      else if (fields.fullName && normalizePersonName(fields.fullName) !== known.normalizedName) messages.push(`CCCD đã thuộc VĐV mã ${holder.code}`);
      else if (fields.code && fields.code.toUpperCase() !== known.code.toUpperCase()) messages.push(`CCCD đã thuộc VĐV mã ${holder.code}, không phải mã ${fields.code}`);
      else return this.fromMatch(matchPlayer({ ...input, code: known.code }, context.index), decision, messages);
      return { target: null, action: 'CREATE_PLAYER', newKey: null, candidates: [] };
    }
    let index = context.index;
    const sameName = fields.code ? [] : (index.byName.get(normalizePersonName(fields.fullName)) ?? []);
    if (hash && sameName.some((player) => context.playersWithIdentity.has(player.id))) {
      index = buildPlayerIndex([...index.byCode.values()].filter((player) => !context.playersWithIdentity.has(player.id)), index.mergedCodes);
    }
    return this.fromMatch(matchPlayer(input, index), decision, messages);
  }

  private fromMatch(match: MatchResult, decision: string | undefined, messages: string[]): Resolution {
    if (match.action === 'ERROR') {
      messages.push(match.message);
      return { target: null, action: 'CREATE_PLAYER', newKey: null, candidates: [] };
    }
    if (match.action === 'LINK_PLAYER') return { target: match.player, action: 'LINK_PLAYER', newKey: null, candidates: [] };
    if (match.action === 'CREATE_PLAYER') return { target: null, action: 'CREATE_PLAYER', newKey: match.newPlayerKey, candidates: [] };
    const candidates = match.candidates.map((player) => player.id);
    const base = { action: 'NEEDS_CONFIRM' as const, newKey: match.newPlayerKey, candidates };
    if (!decision) return { target: null, ...base };
    if (decision === 'NEW' && match.newPlayerKey) return { target: null, ...base, action: 'CREATE_PLAYER' };
    const chosen = match.candidates.find((player) => player.id === decision);
    if (chosen) return { target: chosen, ...base };
    messages.push('Lựa chọn của bạn không còn hợp lệ, hãy kiểm tra lại file');
    return { target: null, ...base };
  }

  /** Fill-blanks policy: a differing birth date or CCCD, or another current unit, is an error; phone/email never overwrite. */
  private checkLink(target: KnownPlayer, fields: PlayerRowFields, hash: string | null, unitId: string | null, messages: string[]): void {
    const { context } = this;
    if (target.birthDate && fields.birthDate && dateOnly(target.birthDate) !== fields.birthDate) messages.push(`Ngày sinh khác dữ liệu hệ thống của VĐV mã ${target.code}`);
    else if (!target.birthDate && target.birthYear !== null && fields.birthYear !== null && target.birthYear !== fields.birthYear) messages.push(`Năm sinh khác dữ liệu hệ thống của VĐV mã ${target.code}`);
    if (hash && context.playersWithIdentity.has(target.id) && context.identityByHash.get(hash)?.playerId !== target.id) {
      messages.push(`VĐV mã ${target.code} đang có CCCD khác trong hệ thống`);
    }
    const stint = context.openStints.get(target.id);
    if (unitId && stint && stint.unitId !== unitId) messages.push(`Đơn vị khác hệ thống (đang ở ${stint.unitName}); đổi đơn vị trong hồ sơ`);
  }

  private checkNewDuplicate(rowNo: number, newKey: string | null, hash: string | null, messages: string[]): void {
    // Two new people with the same name/gender/year are only distinct when each carries its own CCCD.
    if (!newKey || hash) return;
    const first = this.seenNewKeys.get(newKey);
    if (first !== undefined) messages.push(`Trùng dòng ${first} trong file (cùng họ tên, giới tính, năm sinh)`);
    else this.seenNewKeys.set(newKey, rowNo);
  }
}
