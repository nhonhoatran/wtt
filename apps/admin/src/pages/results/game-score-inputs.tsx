import { Flex, Grid, Input, theme, Typography } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { digitsOnly, shouldAdvance, splitPastedScore } from './game-quick-entry';
import { GameScorePhoneRows, type CellProps, type GameRowState } from './game-score-phone-rows';
import type { DraftAnalysis, GameDraft } from './score-draft';

interface GameScoreInputsProps {
  draft: readonly GameDraft[];
  analysis: DraftAnalysis;
  disabled: boolean;
  side1Name: string;
  side2Name: string;
  /** The match rules: the target decides when typing moves on to the next cell on a phone, and what quick mode fills in. */
  format: { pointsPerGame: number; winBy: number };
  onChange: (index: number, patch: Partial<GameDraft>) => void;
  /** Enter on the last cell of a game; the form submits when the result is valid. */
  onSubmit: () => void;
  /** Focus moved from a filled game to another game's cell: the game is done being typed. */
  onGameDone?: (number: number) => void;
  /** Point the notice for a game still in play at "Trận không đấu đủ…" (the drawer has it, the amend modal does not). */
  abandonHint?: boolean;
  /** Focus the first cell once the drawer or modal has opened; off for a match not yet started. Read once, at mount: a later change (the first save starting the match) must not move focus. */
  autoFocusFirst?: boolean;
}

const FOCUS_DELAY_MS = 80;
const LABEL_COLUMN = 'minmax(56px, 1fr)';
const GAME_COLUMN = 'minmax(46px, 72px)';
const WINNER_COLUMN = 'minmax(40px, 64px)';
const centered = { textAlign: 'center', padding: '4px 2px' } as const;

export function GameScoreInputs({ draft, analysis, disabled, side1Name, side2Name, format, onChange, onSubmit, onGameDone, abandonHint = false, autoFocusFirst = true }: GameScoreInputsProps) {
  const { token } = theme.useToken();
  const phone = !Grid.useBreakpoint().sm;
  const root = useRef<HTMLDivElement>(null);
  const [touched, setTouched] = useState<ReadonlySet<number>>(new Set());
  const names = [side1Name, side2Name] as const;
  const wins = [analysis.outcome.games1, analysis.outcome.games2];
  const shownErrors = draft.map((_, index) => index + 1).filter((number) => touched.has(number) && analysis.gameErrors[number]);

  const focusCell = (index: number, side: number) => root.current?.querySelector<HTMLInputElement>(`[data-cell="${index}-${side}"]:not(:disabled)`)?.focus();
  const touch = (number: number) => setTouched((current) => new Set(current).add(number));
  // The drawer or modal grabs focus while it animates open, so the first cell is focused just after.
  const focusOnOpen = useRef(autoFocusFirst);
  useEffect(() => {
    if (!focusOnOpen.current) return;
    const timer = setTimeout(() => {
      const inputs = root.current;
      // Keep the score cell or quick-entry control the operator has already reached.
      if (!inputs || inputs.contains(inputs.ownerDocument.activeElement)) return;
      focusCell(0, 0);
    }, FOCUS_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);
  /** Enter on a game's last input: the form submits when the result is valid; returns whether it did. */
  const enterGame = (index: number) => {
    touch(index + 1);
    if (analysis.outcome.valid) onSubmit();
    return analysis.outcome.valid;
  };
  const onEnter = (index: number, side: number) => {
    if (side === 0) return focusCell(index, 1);
    if (!enterGame(index)) focusCell(index + 1, 0);
  };
  // After the render, so a game the typed value just decided has its later cells locked and takes no focus.
  const advance = (index: number, side: number) => {
    const toNextGame = side === 1 && draft[index]?.a !== '';
    setTimeout(() => (side === 0 ? focusCell(index, 1) : toNextGame ? focusCell(index + 1, 0) : focusCell(index, 0)), 0);
  };

  const state = (index: number): GameRowState & { faded: boolean } => {
    const game = draft[index]!;
    const number = index + 1;
    const invalid = touched.has(number) && Boolean(analysis.gameErrors[number]);
    const pastDecision = analysis.decidedAt !== null && number > analysis.decidedAt;
    const locked = disabled || (pastDecision && game.a === '' && game.b === '');
    return { invalid, faded: pastDecision && !invalid, locked, status: invalid ? 'error' : analysis.unfinishedGame === number ? 'warning' : undefined };
  };
  const leaveGame = (index: number, toAnotherGame: boolean) => {
    const game = draft[index];
    if (!game || game.a === '' || game.b === '') return;
    touch(index + 1);
    if (toAnotherGame) onGameDone?.(index + 1);
  };
  const cell = (index: number, side: number): CellProps => {
    const { invalid, faded, locked, status } = state(index);
    const game = draft[index]!;
    return {
      'data-cell': `${index}-${side}`,
      'aria-label': `Ván ${index + 1}: điểm ${names[side]}`,
      'aria-invalid': invalid,
      inputMode: 'numeric',
      status,
      disabled: locked,
      value: side === 0 ? game.a : game.b,
      style: { opacity: faded ? 0.45 : 1 },
      onChange: (event) => {
        // "11-5" inserted by a keyboard's clipboard or an IME arrives as a change, not a paste: it is still a whole game.
        const whole = splitPastedScore(event.target.value);
        if (whole) {
          onChange(index, whole);
          if (phone) setTimeout(() => focusCell(index + 1, 0), 0);
          return;
        }
        const value = digitsOnly(event.target.value);
        onChange(index, side === 0 ? { a: value } : { b: value });
        if (phone && shouldAdvance(value, format.pointsPerGame)) advance(index, side);
      },
      onBlur: (event) => {
        if (game.a === '' || game.b === '') return;
        touch(index + 1);
        const next = event.relatedTarget instanceof HTMLElement ? event.relatedTarget.dataset.cell : undefined;
        if (next !== undefined && !next.startsWith(`${index}-`)) onGameDone?.(index + 1);
      },
      onFocus: (event) => event.target.select(),
      // "11-5" pasted into either cell fills the whole game.
      onPaste: (event) => {
        const pasted = splitPastedScore(event.clipboardData.getData('text'));
        if (!pasted) return;
        event.preventDefault();
        onChange(index, pasted);
        if (phone) setTimeout(() => focusCell(index + 1, 0), 0);
      },
      onPressEnter: () => onEnter(index, side),
    };
  };

  return (
    <Flex vertical gap="small">
      <div ref={root}>
        {phone ? (
          <GameScorePhoneRows draft={draft} names={names} format={format} cell={cell} state={state} onChange={onChange} focusCell={focusCell} leaveGame={leaveGame} enterGame={enterGame} />
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: `${LABEL_COLUMN} repeat(${draft.length}, ${GAME_COLUMN}) ${WINNER_COLUMN}`, gap: 6, alignItems: 'center' }}>
            {draft.map((_, index) => (
              <Typography.Text key={`head-${index}`} type="secondary" style={{ gridRow: 1, gridColumn: index + 2, textAlign: 'center', fontSize: token.fontSizeSM }}>{`Ván ${index + 1}`}</Typography.Text>
            ))}
            <Typography.Text type="secondary" style={{ gridRow: 1, gridColumn: draft.length + 2, textAlign: 'center', fontSize: token.fontSizeSM }}>
              Ván thắng
            </Typography.Text>
            {names.map((name, side) => (
              <Typography.Text key={`name-${side}`} strong ellipsis={{ tooltip: name }} style={{ gridRow: side + 2, gridColumn: 1 }}>
                {name}
              </Typography.Text>
            ))}
            {draft.map((_, index) =>
              [0, 1].map((side) => {
                const props = cell(index, side);
                return <Input key={`${index}-${side}`} {...props} style={{ ...centered, ...props.style, gridRow: side + 2, gridColumn: index + 2 }} />;
              }),
            )}
            {wins.map((count, side) => (
              <Typography.Text key={`wins-${side}`} strong style={{ gridRow: side + 2, gridColumn: draft.length + 2, textAlign: 'center' }}>
                {analysis.entered.length > 0 ? count : '–'}
              </Typography.Text>
            ))}
          </div>
        )}
      </div>
      {/* Shown as soon as it is true, not on blur: a line that appears on blur would shift the buttons under a click in progress. */}
      {analysis.unfinishedGame !== null && (
        <Typography.Text type="warning">{`Ván ${analysis.unfinishedGame} chưa xong.${abandonHint ? ' Nếu trận dừng giữa chừng, bấm "Trận không đấu đủ…".' : ''}`}</Typography.Text>
      )}
      {shownErrors.map((number) => (
        <Typography.Text key={number} type="danger" role="alert">
          {analysis.gameErrors[number]}
        </Typography.Text>
      ))}
    </Flex>
  );
}
