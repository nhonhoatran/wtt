import { PlusOutlined } from '@ant-design/icons';
import { Button, Flex, Radio, Typography, type RefSelectProps } from 'antd';
import { useRef, useState } from 'react';
import { PlayerLookupSelect } from '../../components/player-lookup-select';
import { GENDER_OPTIONS, type Gender, type PlayerLookupItem } from '../../resources/players/player-labels';
import { AddEntryFeedbackText } from './add-entry-feedback';
import type { useTeamRoster } from './use-team-roster';

const LOOKUP_WIDTH = 340;

interface TeamMemberAddRowProps {
  roster: ReturnType<typeof useTeamRoster>;
  /** Lookup pre-filter from the discipline's gender rule. */
  gender: Gender | undefined;
  canOverride: boolean;
}

/** Lookup + "Thêm vào đội", with the add-entry form's create-new gender pick and refusal feedback. */
export function TeamMemberAddRow({ roster, gender, canOverride }: TeamMemberAddRowProps) {
  const [picked, setPicked] = useState<PlayerLookupItem | null>(null);
  const [pendingNew, setPendingNew] = useState<string | null>(null);
  const lookupRef = useRef<RefSelectProps>(null);

  const add = async (player: PlayerLookupItem | null = picked) => {
    if (!player || (await roster.addMember(player.id)) === false) return;
    setPicked(null);
    setTimeout(() => lookupRef.current?.focus());
  };
  const overrideAdd = async (reason: string) => {
    const added = await roster.addWithReason(reason);
    if (added) setPicked(null);
    return added;
  };
  const createAndAdd = async (name: string, playerGender: Gender) => {
    setPendingNew(null);
    const player = await roster.createPlayer(name, playerGender);
    if (player) await add(player);
  };

  return (
    <>
      <Flex gap="small" wrap align="center">
        <PlayerLookupSelect
          selectRef={lookupRef}
          autoFocus
          value={picked}
          onChange={(player) => {
            roster.clearFeedback();
            setPicked(player);
          }}
          onEnter={() => void add()}
          gender={gender}
          excludeIds={roster.team.members.map((member) => member.playerId)}
          onCreateNew={(name) => (gender ? void createAndAdd(name, gender) : setPendingNew(name))}
          placeholder="Gõ tên hoặc mã VĐV rồi Enter"
          aria-label="Thêm VĐV vào đội"
          status={roster.feedback ? 'error' : undefined}
          style={{ width: LOOKUP_WIDTH }}
        />
        <Button type="primary" icon={<PlusOutlined />} disabled={!picked} loading={roster.saving} onClick={() => void add()}>
          Thêm vào đội
        </Button>
      </Flex>
      {pendingNew !== null && (
        <Flex gap="small" align="center" wrap>
          <Typography.Text>Giới tính của "{pendingNew}":</Typography.Text>
          <Radio.Group optionType="button" options={GENDER_OPTIONS} onChange={(event) => void createAndAdd(pendingNew, event.target.value as Gender)} />
          <Button type="link" onClick={() => setPendingNew(null)}>
            Hủy
          </Button>
        </Flex>
      )}
      {roster.feedback && <AddEntryFeedbackText feedback={roster.feedback} canOverride={canOverride} saving={roster.saving} onOverride={overrideAdd} />}
    </>
  );
}
