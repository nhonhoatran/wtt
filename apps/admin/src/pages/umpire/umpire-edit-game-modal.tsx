import type { ScoreFormat } from '@kamito/competition-engine';
import { Alert, InputNumber, Modal, Flex, Typography } from 'antd';
import { useEffect, useState } from 'react';
import { editScoreProblem } from './live-point-view';

interface UmpireEditGameModalProps {
  open: boolean;
  gameNo: number;
  /** Names and score in the order the columns are shown. */
  names: [string, string];
  initial: [number, number];
  format: ScoreFormat;
  /** True when the left column is side 2: the answer is turned back to side order. */
  swapped: boolean;
  onCancel: () => void;
  onSave: (score1: number, score2: number) => void;
}

export function UmpireEditGameModal({ open, gameNo, names, initial, format, swapped, onCancel, onSave }: UmpireEditGameModalProps) {
  const [left, setLeft] = useState<number | null>(initial[0]);
  const [right, setRight] = useState<number | null>(initial[1]);
  useEffect(() => {
    if (!open) return;
    setLeft(initial[0]);
    setRight(initial[1]);
  }, [open]);
  const problem = editScoreProblem(left, right, format, gameNo);
  const save = () => {
    if (problem || left === null || right === null) return;
    onSave(swapped ? right : left, swapped ? left : right);
  };
  return (
    <Modal open={open} title={`Sửa tỷ số ván ${gameNo}`} okText="Lưu tỷ số" cancelText="Hủy" onOk={save} onCancel={onCancel} okButtonProps={{ size: 'large', disabled: problem !== null }} cancelButtonProps={{ size: 'large' }} destroyOnHidden>
      <Flex vertical gap="middle">
        <Typography.Text type="secondary">Chỉ đổi tỷ số của ván đang đấu. Sau khi lưu, bấm điểm tiếp từ tỷ số này.</Typography.Text>
        {([[names[0], left, setLeft], [names[1], right, setRight]] as const).map(([name, value, set], index) => (
          <Flex key={index} vertical gap={4}>
            <label htmlFor={`umpire-edit-${index}`}>{name}</label>
            <InputNumber id={`umpire-edit-${index}`} size="large" inputMode="numeric" min={0} max={99} precision={0} value={value} onChange={set} onPressEnter={save} autoFocus={index === 0} style={{ width: '100%', minHeight: 48 }} />
          </Flex>
        ))}
        {problem && <Alert type="warning" showIcon message={problem} />}
      </Flex>
    </Modal>
  );
}
