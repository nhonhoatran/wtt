import { Flex, Input, Segmented, Switch, theme, Typography, type InputProps } from 'antd';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { digitsOnly, quickGame, splitPastedScore } from './game-quick-entry';
import type { GameDraft } from './score-draft';

export type CellProps = InputProps & { 'data-cell': string };
export interface GameRowState {
  status: 'error' | 'warning' | undefined;
  invalid: boolean;
  locked: boolean;
}

interface GameScorePhoneRowsProps {
  draft: readonly GameDraft[];
  names: readonly [string, string];
  format: { pointsPerGame: number; winBy: number };
  /** The shared cell props (cell id, label, value, blur, paste and Enter handling) for one score input. */
  cell: (index: number, side: number) => CellProps;
  state: (index: number) => GameRowState;
  onChange: (index: number, patch: Partial<GameDraft>) => void;
  focusCell: (index: number, side: number) => void;
  /** The loser input of a game lost focus; `toAnotherGame` when focus went to another game's winner or loser control (the game is done being typed). */
  leaveGame: (index: number, toAnotherGame: boolean) => void;
  /** Enter on a game's last input: true when it submitted the result. */
  enterGame: (index: number) => boolean;
}

const NO_WINNER = 0;
const QUICK_STORAGE_KEY = 'kamito.admin.results.quick-entry';
const WINNER_CONTROL = '.ant-segmented, [data-cell]';

/** Winner of a typed game, when both scores are in and differ. */
function typedWinner(game: GameDraft | undefined): 1 | 2 | undefined {
  if (!game || game.a === '' || game.b === '' || game.a === game.b) return undefined;
  return Number(game.a) > Number(game.b) ? 1 : 2;
}

/** Quick mode is remembered on this device: a phone at one table stays in the mode its operator chose. */
const readQuick = (): boolean => {
  try {
    return localStorage.getItem(QUICK_STORAGE_KEY) === 'on';
  } catch {
    return false;
  }
};
const storeQuick = (on: boolean) => {
  try {
    localStorage.setItem(QUICK_STORAGE_KEY, on ? 'on' : 'off');
  } catch {
    // Private mode or a full disk: the switch still works for this visit.
  }
};
const gameKey = (game: GameDraft | undefined) => `${game?.a}|${game?.b}`;

/** Phone layout: one row per game with large inputs, or "quick" mode: tap the game's winner, type the loser's points. */
export function GameScorePhoneRows({ draft, names, format, cell, state, onChange, focusCell, leaveGame, enterGame }: GameScorePhoneRowsProps) {
  const { token } = theme.useToken();
  const [quick, setQuick] = useState(readQuick);
  const [picked, setPicked] = useState<Record<number, 1 | 2>>({});
  // What this component last wrote per game: a different draft means it was replaced elsewhere (reload, restore, keep saved).
  const written = useRef<Record<number, string>>({});
  useEffect(() => {
    setPicked((current) => {
      const entries = Object.entries(current);
      const kept = entries.filter(([index]) => written.current[Number(index)] === gameKey(draft[Number(index)]));
      return kept.length === entries.length ? current : Object.fromEntries(kept);
    });
  }, [draft]);
  // Scores in the draft decide the winner; a pick only stands in until the loser's points are typed.
  const winnerOf = (index: number) => typedWinner(draft[index]) ?? picked[index];
  const loserText = (index: number) => (winnerOf(index) === 1 ? draft[index]?.b : draft[index]?.a) ?? '';
  const write = (index: number, game: GameDraft) => {
    written.current[index] = gameKey(game);
    onChange(index, game);
  };

  const pickWinner = (index: number, winner: 1 | 2) => {
    const loser = loserText(index);
    written.current[index] = gameKey(draft[index]);
    setPicked((current) => ({ ...current, [index]: winner }));
    if (loser !== '') write(index, quickGame(format, winner, Number(loser)));
    // The loser's input is enabled once a winner is picked, so focus it after the next render.
    setTimeout(() => focusCell(index, 1), 0);
  };
  const typeLoser = (index: number, value: string) => {
    // "11-5" inserted by a keyboard's clipboard or an IME is a whole game: its own scores decide the winner.
    const whole = splitPastedScore(value);
    if (whole) return write(index, whole);
    const winner = winnerOf(index);
    if (!winner) return;
    const digits = digitsOnly(value);
    write(index, digits === '' ? { a: '', b: '' } : quickGame(format, winner, Number(digits)));
  };
  const onLoserEnter = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (enterGame(index)) return;
    // Next game's winner control: its loser input stays off until a winner is picked.
    event.currentTarget.closest('[data-phone-rows]')?.querySelectorAll<HTMLElement>('.ant-segmented')[index + 1]?.querySelector('input')?.focus();
  };
  const switchMode = (on: boolean) => {
    setQuick(on);
    storeQuick(on);
  };
  const last = draft.length - 1;

  return (
    <Flex vertical gap="small" data-phone-rows>
      <Flex align="center" gap="small">
        <Switch size="small" checked={quick} onChange={switchMode} aria-label="Nhập nhanh" />
        <Typography.Text>Nhập nhanh</Typography.Text>
        {quick && <Typography.Text type="secondary">Chạm người thắng ván, rồi gõ điểm bên thua</Typography.Text>}
      </Flex>
      {quick ? (
        draft.map((game, index) => {
          const { locked, status, invalid } = state(index);
          const winner = winnerOf(index);
          return (
            <Flex key={index} vertical gap={token.marginXS}>
              <Typography.Text type="secondary">{`Ván ${index + 1}${game.a !== '' && game.b !== '' ? `: ${game.a}–${game.b}` : ''}`}</Typography.Text>
              <Segmented
                block
                size="large"
                aria-label={`Ván ${index + 1}: người thắng`}
                disabled={locked}
                value={winner ?? NO_WINNER}
                options={names.map((name, side) => ({ value: side + 1, title: name, label: <Typography.Text ellipsis>{name}</Typography.Text> }))}
                onChange={(value) => pickWinner(index, value === 2 ? 2 : 1)}
              />
              <Input
                size="large"
                data-cell={`${index}-1`}
                aria-label={`Ván ${index + 1}: điểm bên thua`}
                aria-invalid={invalid}
                placeholder="Điểm bên thua"
                inputMode="numeric"
                enterKeyHint={index === last ? 'done' : 'next'}
                status={status}
                disabled={locked || !winner}
                value={loserText(index)}
                style={{ textAlign: 'center' }}
                onChange={(event) => typeLoser(index, event.target.value)}
                onBlur={(event) => leaveGame(index, event.relatedTarget instanceof HTMLElement && event.relatedTarget.closest(WINNER_CONTROL) !== null)}
                onFocus={(event) => event.target.select()}
                onPressEnter={(event) => onLoserEnter(index, event)}
              />
            </Flex>
          );
        })
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr) auto minmax(0, 1fr)', gap: token.marginXS, alignItems: 'center' }}>
          <span />
          <Typography.Text strong ellipsis={{ tooltip: names[0] }} style={{ display: 'block', textAlign: 'center' }}>{names[0]}</Typography.Text>
          <span />
          <Typography.Text strong ellipsis={{ tooltip: names[1] }} style={{ display: 'block', textAlign: 'center' }}>{names[1]}</Typography.Text>
          {draft.map((_, index) => (
            <GameRow key={index} index={index} last={index === last} cell={cell} />
          ))}
        </div>
      )}
    </Flex>
  );
}

function GameRow({ index, last, cell }: { index: number; last: boolean; cell: GameScorePhoneRowsProps['cell'] }) {
  // Enter on a game's second input moves to the next game, or submits on the last one: "done" says so.
  const input = (side: number) => {
    const props = cell(index, side);
    return <Input size="large" enterKeyHint={last && side === 1 ? 'done' : 'next'} {...props} style={{ textAlign: 'center', ...props.style }} />;
  };
  return (
    <>
      <Typography.Text type="secondary">{`Ván ${index + 1}`}</Typography.Text>
      {input(0)}
      <Typography.Text type="secondary">–</Typography.Text>
      {input(1)}
    </>
  );
}
