import { formatVnd } from '@kamito/shared';
import { Alert, DatePicker, Flex, Form, Modal, Typography } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useEffect, useState } from 'react';
import { PAID_DATE_HELP, PAID_DATE_LABEL } from './membership-labels';
import { useMembershipWrite } from './use-membership-write';

export interface PaidTarget {
  playerId: string;
  year: number;
  /** "mã VĐV – họ tên". */
  subject: string;
  /** Amount shown so a wrong row is caught: the row's snapshot or the current fee. */
  amountVnd: number;
  paymentCode: string | null;
}

interface Props {
  target: PaidTarget | null;
  onClose: () => void;
  onDone: () => void;
}

const MODAL_WIDTH = 520;

/** The earliest day offered: 1 Oct of the year before the membership year (an early renewal), so a mistyped year is caught. */
const paidDateFloor = (year: number | undefined) => dayjs(`${(year ?? dayjs().year()) - 1}-10-01`);

/** "Đã nhận tiền" of one row: the day defaults to today and cannot be later; the server checks it against the app time zone. */
export function MembershipPaidModal({ target, onClose, onDone }: Props) {
  const [day, setDay] = useState<Dayjs>(() => dayjs());
  // "Today" is read when the dialog opens, not when the page loaded (a tab left open overnight).
  useEffect(() => {
    if (target) setDay(dayjs());
  }, [target]);
  const { run, busy, problem, clearProblem } = useMembershipWrite(() => {
    onDone();
    onClose();
  }, false);
  const submit = async () => {
    if (!target) return;
    const done = await run({ path: 'paid', body: { playerId: target.playerId, year: target.year, paidAt: day.format('YYYY-MM-DD') } });
    // The row may be stale after a refusal: refetch like the registration actions do.
    if (done === null) onDone();
  };
  return (
    <Modal
      open={Boolean(target)}
      width={MODAL_WIDTH}
      title={target ? `Xác nhận đã nhận hội phí năm ${target.year}` : undefined}
      okText="Đã nhận tiền"
      cancelText="Hủy"
      okButtonProps={{ loading: busy }}
      onOk={submit}
      onCancel={onClose}
      afterClose={() => {
        setDay(dayjs());
        clearProblem();
      }}
      destroyOnHidden
    >
      <Flex vertical gap="middle">
        {problem && <Alert type="error" showIcon message={problem.text} />}
        {target && (
          <Typography.Text>
            {target.subject} · {formatVnd(target.amountVnd, 'vi')}
            {target.paymentCode ? ` · mã ${target.paymentCode}` : ''}
          </Typography.Text>
        )}
        <Form layout="vertical">
          <Form.Item label={PAID_DATE_LABEL} help={PAID_DATE_HELP}>
            <DatePicker value={day} format="DD/MM/YYYY" allowClear={false} disabledDate={(d) => d.isAfter(dayjs(), 'day') || d.isBefore(paidDateFloor(target?.year), 'day')} onChange={(d) => d && setDay(d)} />
          </Form.Item>
        </Form>
      </Flex>
    </Modal>
  );
}
