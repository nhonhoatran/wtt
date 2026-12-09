import { describe, expect, it } from 'vitest';
import { getDictionary } from '../../src/i18n/get-dictionary';

type Locale = 'vi' | 'en';

/** Wording on `main` before sport tokens, copied byte for byte (dot path -> text). */
const BEFORE: Record<Locale, Record<string, string>> = {
  vi: {
    'bracket.tableCode': 'Bàn {code}',
    'bracket.games': 'Điểm từng ván',
    'bracket.gamesTotal': 'Tổng số ván',
    'matches.table.time': 'Giờ · Bàn',
    'match.scoreTable': 'Điểm từng ván',
    'match.game': 'Ván {n}',
    'match.live.gameLabel': 'Ván {n}',
    'match.games': 'Ván thắng',
    'match.scoreCaption': 'Tỉ số ván',
    'match.table': 'Bàn',
    'schedule.table': 'Bàn',
    'groups.gameDiff': 'Ván',
    'board.sessionPending': 'Chưa có trận tiếp theo ở bàn này.',
    'schedule.title': 'Lịch theo buổi / bàn',
    'schedule.tableCode': 'Bàn {code}',
    'schedule.printHint': 'Bản in dùng lịch đang lọc, mỗi buổi / bàn bắt đầu trên trang riêng. Có thể dùng chức năng In của trình duyệt.',
  },
  en: {
    'bracket.tableCode': 'Table {code}',
    'bracket.games': 'Game scores',
    'bracket.gamesTotal': 'Games won',
    'matches.table.time': 'Time · Table',
    'match.scoreTable': 'Game scores',
    'match.game': 'Game {n}',
    'match.live.gameLabel': 'Game {n}',
    'match.games': 'Games',
    'match.scoreCaption': 'Games won',
    'match.table': 'Table',
    'schedule.table': 'Table',
    'groups.gameDiff': 'Games',
    'board.sessionPending': 'No further matches on this table.',
    'schedule.title': 'Schedule by session / table',
    'schedule.tableCode': 'Table {code}',
    'schedule.printHint': "Prints the filtered schedule, starting each session / table on a new page. You can also use your browser's Print command.",
  },
};

const pick = (dictionary: unknown, path: string): unknown =>
  path.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], dictionary);

const collectStrings = (node: unknown, out: string[] = []): string[] => {
  if (typeof node === 'string') out.push(node);
  else if (node && typeof node === 'object') Object.values(node).forEach((child) => collectStrings(child, out));
  return out;
};

describe.each(['vi', 'en'] as const)('sport dictionary (%s)', (locale) => {
  it('keeps the table tennis wording of the 16 event-page keys unchanged', () => {
    const dictionary = getDictionary(locale);
    for (const [path, text] of Object.entries(BEFORE[locale])) expect(pick(dictionary, path), path).toBe(text);
  });

  it('gives the same dictionary for table tennis, no sport and an unknown sport', () => {
    expect(getDictionary(locale, 'TABLE_TENNIS')).toBe(getDictionary(locale));
    expect(getDictionary(locale, null)).toBe(getDictionary(locale));
    expect(getDictionary(locale, 'XYZ')).toBe(getDictionary(locale));
  });

  it('leaves no sport token unfilled anywhere in the dictionary', () => {
    expect(collectStrings(getDictionary(locale)).filter((text) => text.includes('{@'))).toEqual([]);
  });
});
