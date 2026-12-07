import { FileExcelOutlined, UploadOutlined } from '@ant-design/icons';
import { Button, Flex, Modal, Typography, theme } from 'antd';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { apiUrl } from '../../api/api-url';
import { ImportUploadStep } from '../../components/import-wizard';

const MODAL_WIDTH = 560;
const TEMPLATE_HREF = apiUrl('/admin/imports/template?kind=PLAYERS');

/** "Import hồ sơ VĐV": uploads a player-only workbook (no event) and continues on the import's own page. */
export function PlayerImportButton() {
  const { token } = theme.useToken();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button icon={<UploadOutlined />} onClick={() => setOpen(true)}>
        Import hồ sơ VĐV
      </Button>
      <Modal title="Import hồ sơ VĐV từ Excel" open={open} footer={null} destroyOnHidden width={MODAL_WIDTH} onCancel={() => setOpen(false)}>
        <Flex vertical gap={token.margin}>
          <Flex gap="small" align="center" wrap>
            <Button icon={<FileExcelOutlined />} href={TEMPLATE_HREF}>
              Tải file mẫu
            </Button>
          </Flex>
          <Typography.Paragraph type="secondary" style={{ margin: 0 }}>
            Tạo hoặc bổ sung hồ sơ VĐV, không gắn với giải đấu. Số CCCD gồm đúng 12 chữ số; hệ thống lưu mã hóa và chỉ hiển thị 4 số cuối.
          </Typography.Paragraph>
          <ImportUploadStep
            kind="PLAYERS"
            onJobCreated={(jobId) => {
              setOpen(false);
              navigate(`/imports/${jobId}`);
            }}
          />
        </Flex>
      </Modal>
    </>
  );
}
