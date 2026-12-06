import type { TieView } from '@kamito/shared';
import { Button, Flex, Radio, Space, Typography } from 'antd';
import { useEffect, useState } from 'react';

type Side = 1 | 2;

interface TieSideLotPickerProps {
  tie: Pick<TieView, 'abcSide' | 'sidesLocked' | 'sidesPending'>;
  names: Record<Side, string>;
  /** May record the lot (`matches.update`, own tie, not decided); otherwise the result is text. */
  editable: boolean;
  /** An unsaved line-up pick exists: the lot cannot change under it (disabled, with the reason). */
  blocked?: boolean;
  busy: boolean;
  onSave: (abcSide: Side) => void;
}

/** Which team drew A-B-C (the other plays X-Y-Z): picked once per tie, locked as soon as a line-up row exists. */
export function TieSideLotPicker({ tie, names, editable, blocked = false, busy, onSave }: TieSideLotPickerProps) {
  const saved: Side | undefined = tie.sidesPending ? undefined : tie.abcSide;
  const [picked, setPicked] = useState<Side | undefined>(saved);
  useEffect(() => setPicked(saved), [saved]);

  if (!editable || tie.sidesLocked) {
    return <Typography.Text>{saved ? `${names[saved]} đánh A-B-C` : 'Chưa có kết quả bốc thăm bên A-B-C'}</Typography.Text>;
  }
  return (
    <Flex vertical gap="small">
      <Typography.Text strong>Đội chọn A-B-C</Typography.Text>
      <Radio.Group value={picked} disabled={blocked} onChange={(event) => setPicked(event.target.value as Side)}>
        <Space direction="vertical">
          <Radio value={1}>{names[1]}</Radio>
          <Radio value={2}>{names[2]}</Radio>
        </Space>
      </Radio.Group>
      <Button type="primary" disabled={blocked || picked === undefined || picked === saved} loading={busy && picked !== saved} onClick={() => picked && onSave(picked)} style={{ alignSelf: 'flex-start' }}>
        Lưu kết quả bốc thăm
      </Button>
      {blocked && <Typography.Text type="secondary">Lưu hoặc bỏ thứ tự đang chọn trước khi đổi bên A-B-C</Typography.Text>}
    </Flex>
  );
}
