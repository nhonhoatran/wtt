import { MEMBERSHIP_NOTE_MAX, MEMBERSHIP_NOTE_MIN } from '@kamito/shared';
import { Alert, Flex, Form, Input, Modal } from 'antd';
import { useState } from 'react';
import { WAIVE_NOTE_HELP, WAIVE_NOTE_LABEL } from './membership-labels';
import { useMembershipWrite, type MembershipWrite } from './use-membership-write';

const MODAL_WIDTH = 560;

export interface WaiveTarget {
  /** Row or bulk: the write is built here from the typed reason. */
  build: (note: string) => MembershipWrite;
  title: string;
  subject: string;
}

interface Props {
  target: WaiveTarget | null;
  onClose: () => void;
  onDone: () => void;
}

/** "Miễn phí" asks for the reason first (3 to 500 characters); the same dialog serves one row and the bulk bar. */
export function MembershipWaiveModal({ target, onClose, onDone }: Props) {
  const [note, setNote] = useState('');
  const { run, busy, problem, clearProblem } = useMembershipWrite(() => {
    onDone();
    onClose();
  }, false);
  const tooShort = note.trim().length < MEMBERSHIP_NOTE_MIN;
  return (
    <Modal
      width={MODAL_WIDTH}
      open={Boolean(target)}
      title={target?.title}
      okText="Miễn phí"
      cancelText="Hủy"
      okButtonProps={{ loading: busy, disabled: tooShort }}
      onOk={() => target && run(target.build(note.trim()))}
      onCancel={onClose}
      afterClose={() => {
        setNote('');
        clearProblem();
      }}
      destroyOnHidden
    >
      <Flex vertical gap="middle">
        {problem && <Alert type="error" showIcon message={problem.text} />}
        {target && <div>{target.subject}</div>}
        <Form layout="vertical">
          <Form.Item label={WAIVE_NOTE_LABEL} required help={WAIVE_NOTE_HELP}>
            <Input.TextArea rows={2} maxLength={MEMBERSHIP_NOTE_MAX} value={note} onChange={(event) => setNote(event.target.value)} />
          </Form.Item>
        </Form>
      </Flex>
    </Modal>
  );
}
