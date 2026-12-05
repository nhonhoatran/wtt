import { UNIT_KIND_LABELS, type UnitKind } from '@kamito/shared';
import { Form, Input, Select } from 'antd';
import { CatalogCreatePage, CatalogEditPage, IsActiveField } from '../catalog-common/catalog-form-pages';

export interface UnitRecord {
  id: string;
  code: string;
  name: string;
  nameEn: string | null;
  kind: UnitKind;
  isActive: boolean;
}

export const UNIT_KIND_OPTIONS = (Object.keys(UNIT_KIND_LABELS) as UnitKind[]).map((value) => ({ value, label: UNIT_KIND_LABELS[value] }));

function UnitFields() {
  return (
    <>
      <Form.Item name="code" label="Mã" rules={[{ required: true, message: 'Nhập mã' }]} extra="Chữ in hoa, số, gạch ngang hoặc gạch dưới. Ví dụ: HANOI.">
        <Input autoFocus />
      </Form.Item>
      <Form.Item name="name" label="Tên" rules={[{ required: true, message: 'Nhập tên' }]}>
        <Input />
      </Form.Item>
      <Form.Item name="nameEn" label="Tên tiếng Anh">
        <Input />
      </Form.Item>
      <Form.Item name="kind" label="Loại" rules={[{ required: true, message: 'Chọn loại' }]}>
        <Select options={UNIT_KIND_OPTIONS} placeholder="Chọn loại" />
      </Form.Item>
      <IsActiveField extra="Tắt để không chọn được cho đăng ký mới mà vẫn giữ dữ liệu cũ." />
    </>
  );
}

export function UnitCreate() {
  return (
    <CatalogCreatePage resource="units" title="Thêm đơn vị" saveText="Tạo đơn vị">
      <UnitFields />
    </CatalogCreatePage>
  );
}

export function UnitEdit() {
  return (
    <CatalogEditPage<UnitRecord> resource="units" title={(unit) => (unit ? `Sửa: ${unit.name}` : 'Sửa đơn vị')}>
      {() => <UnitFields />}
    </CatalogEditPage>
  );
}
