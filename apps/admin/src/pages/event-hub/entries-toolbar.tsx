import { DownloadOutlined, FileExcelOutlined, PlusOutlined, TeamOutlined, UploadOutlined } from '@ant-design/icons';
import { Button, Space } from 'antd';
import { apiFetch } from '../../api/http-client';
import { apiUrl } from '../../api/api-url';
import { useApiMutation } from '../../api/use-api-mutation';

interface EntriesToolbarProps {
  eventId: string;
  subEventId: string;
  canCreate: boolean;
  canUpdate: boolean;
  /** Toggle label of the add panel: "Thêm VĐV", or "Thêm đội" for a team sub-event. */
  addLabel: string;
  addOpen: boolean;
  importOpen: boolean;
  onToggleAdd: () => void;
  onToggleImport: () => void;
  /** Refreshes the table after units were filled in. */
  onUnitsFilled: () => unknown;
}

interface FillUnitsResult {
  data: { filled: number; ambiguous: unknown[] };
}

const fillText = ({ data }: FillUnitsResult) =>
  data.ambiguous.length ? `Đã điền ${data.filled} đơn vị; ${data.ambiguous.length} cặp khác đơn vị, cần chọn tay` : `Đã điền ${data.filled} đơn vị`;

export function EntriesToolbar({ eventId, subEventId, canCreate, canUpdate, addLabel, addOpen, importOpen, onToggleAdd, onToggleImport, onUnitsFilled }: EntriesToolbarProps) {
  const fillUnits = useApiMutation<void, FillUnitsResult>({
    call: () => apiFetch<FillUnitsResult>(`/admin/sub-events/${subEventId}/entries/fill-units`, { method: 'POST' }),
    successText: fillText,
    onSuccess: onUnitsFilled,
  });
  const templateHref = apiUrl(`/admin/imports/template?eventId=${encodeURIComponent(eventId)}`);
  const exportHref = apiUrl(`/admin/exports/entries?${new URLSearchParams({ eventId, subEventId })}`);
  return (
    <Space wrap>
      <Button icon={<FileExcelOutlined />} href={templateHref}>
        Tải file mẫu
      </Button>
      <Button icon={<DownloadOutlined />} href={exportHref}>
        Xuất Excel
      </Button>
      {canUpdate && (
        <Button icon={<TeamOutlined />} loading={fillUnits.busy} onClick={() => void fillUnits.run()}>
          Điền đơn vị từ hồ sơ VĐV
        </Button>
      )}
      {canCreate && (
        <>
          <Button icon={<UploadOutlined />} type={importOpen ? 'primary' : 'default'} aria-pressed={importOpen} onClick={onToggleImport}>
            Nhập từ Excel
          </Button>
          <Button type={addOpen ? 'default' : 'primary'} icon={<PlusOutlined />} aria-expanded={addOpen} onClick={onToggleAdd}>
            {addLabel}
          </Button>
        </>
      )}
    </Space>
  );
}
