import '@ant-design/v5-patch-for-react-19';
import { App, Button, Form, Table } from 'antd';
import { createRoot } from 'react-dom/client';
import { GroupScoringRuleFields } from '../../src/resources/group-scoring-rules/group-scoring-rule-form';
import { standingsColumns } from '../../src/pages/event-hub/group-standings-columns';

const locked = new URLSearchParams(location.search).get('locked') === '1';
const initialValues = {
  name: 'Luật thử', pointsWin: 2, pointsLoss: 1, pointsWalkoverLoss: 0, pointsUnfinishedLoss: 1, pointsDisqualifiedLoss: null,
  unfinishedMatchScoring: 'COUNT_PLAYED_ONLY', tiebreakers: ['GAME_RATIO', 'DRAW_OF_LOTS'], autoDrawLots: false, isDefault: false, isActive: true,
};
const row = (rank: number, name: string, byLot: boolean) => ({ rank, name, played: 2, won: 1, lost: 1, gamesFor: 3, gamesAgainst: 3, matchPoints: 3, qualified: rank < 3, byLot });
const rows = [row(1, 'An', true), row(2, 'Bình', true), row(3, 'Cường', true), row(4, 'Dũng', false)];

function Fixture() {
  return (
    <App>
      <Form
        layout="vertical"
        initialValues={initialValues}
        onFinish={(values) => { void fetch('/test/submit', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(values) }); }}
      >
        <GroupScoringRuleFields rulesLocked={locked} />
        <Button htmlType="submit" type="primary">Lưu</Button>
      </Form>
      <Table rowKey="rank" size="small" pagination={false} dataSource={rows} columns={standingsColumns<(typeof rows)[number]>((r) => r.name, { nameTitle: 'VĐV' })} />
    </App>
  );
}

createRoot(document.getElementById('root')!).render(<Fixture />);
