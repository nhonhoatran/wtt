import { useForm } from '@refinedev/antd';
import { Edit } from '../../components/crud-page';
import { useCan } from '@refinedev/core';
import { Alert, App, Form, theme } from 'antd';
import { showWarnings, warningsOf } from '../../api/write-warnings';
import { Link, useParams } from 'react-router';
import { cleanPlayerValues, fillBirthYear, PlayerFormFields } from './player-form';
import { PLAYER_FORM_MAX_WIDTH, playerCodeName, type PlayerDetail } from './player-labels';
import { PlayerIdentityField } from './player-identity-field';
import { PlayerUnitHistorySection } from './player-unit-history-section';

/** Read-only for a merged profile (kept for history and redirects) and for roles that may only view players. */
export function PlayerEdit() {
  const { token } = theme.useToken();
  const { message } = App.useApp();
  const { id } = useParams();
  const { formProps, saveButtonProps, query, form } = useForm<PlayerDetail>({
    resource: 'players',
    action: 'edit',
    id,
    redirect: 'list',
    onMutationSuccess: (result) => showWarnings(message, warningsOf(result)),
  });
  const record = query?.data?.data;
  const mergedInto = record?.mergedIntoId ? record.mergedInto : null;
  const merged = Boolean(record?.mergedIntoId);
  const canUpdate = useCan({ resource: 'players', action: 'update' }).data?.can ?? false;
  const readOnly = merged || !canUpdate;

  return (
    <Edit
      title={record ? `Sửa: ${playerCodeName(record)}` : 'Sửa VĐV'}
      saveButtonProps={{ ...saveButtonProps, hidden: readOnly }}
      deleteButtonProps={{ hidden: true }}
    >
      {merged && (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: token.margin, maxWidth: PLAYER_FORM_MAX_WIDTH }}
          message={
            <>
              Đã gộp vào{' '}
              {mergedInto ? <Link to={`/players/${mergedInto.id}/edit`}>{playerCodeName(mergedInto)}</Link> : 'hồ sơ khác'}. Hồ sơ này chỉ xem, không sửa
              được.
            </>
          }
        />
      )}
      <Form
        {...formProps}
        layout="vertical"
        disabled={readOnly}
        onValuesChange={(changed) => fillBirthYear(form, changed)}
        onFinish={(values) => formProps.onFinish?.(cleanPlayerValues(values, 'edit'))}
        style={{ maxWidth: PLAYER_FORM_MAX_WIDTH }}
      >
        <PlayerFormFields form={form} showPrivate={canUpdate} />
      </Form>
      {id && record?.identity !== undefined && (
        <div style={{ marginTop: token.margin }}>
          <PlayerIdentityField playerId={id} masked={record.identity?.masked ?? null} configured={record.identityConfigured ?? false} canWrite={!readOnly} onChanged={() => void query?.refetch()} />
        </div>
      )}
      {id && (
        <div style={{ marginTop: token.margin }}>
          <PlayerUnitHistorySection playerId={id} readOnly={readOnly} />
        </div>
      )}
    </Edit>
  );
}
