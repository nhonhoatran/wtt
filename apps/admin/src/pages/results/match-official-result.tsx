import { Flex, Typography } from 'antd';
import { timeInZone } from '../event-hub/schedule-types';
import { amendedByLine, officialByLine } from './match-conflict-text';
import { RESULT_TYPE_LABELS, type MatchDetail } from './match-types';

export function MatchOfficialResult({ detail, names, timeZone }: { detail: MatchDetail; names: Record<1 | 2, string>; timeZone: string }) {
  const timeAt = (iso: string) => timeInZone(iso, timeZone);
  const by = officialByLine(detail, timeAt);
  const amended = amendedByLine(detail, timeAt);
  return (
    <Flex vertical gap="small">
      {detail.winnerSide && (
        <Typography.Text strong>
          {`Người thắng: ${names[detail.winnerSide]} (${detail.games1}–${detail.games2})`}
          {detail.resultType && detail.resultType !== 'NORMAL' ? ` · ${RESULT_TYPE_LABELS[detail.resultType]}` : ''}
        </Typography.Text>
      )}
      {by && <Typography.Text type="secondary">{by}</Typography.Text>}
      {amended && <Typography.Text type="secondary">{amended}</Typography.Text>}
      {detail.games.map((game) => (
        <Typography.Text key={game.number}>{`Ván ${game.number}: ${game.score1}–${game.score2}`}</Typography.Text>
      ))}
    </Flex>
  );
}
