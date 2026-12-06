import { Alert, Flex } from 'antd';
import type { UnitOutlook } from './draw-types';

/** Warnings shown while "Tách VĐV cùng đơn vị" is on; nothing when the units can be kept apart. */
export function DrawUnitOutlookAlert({ outlook }: { outlook: UnitOutlook | undefined }) {
  if (!outlook) return null;
  const messages =
    outlook.withUnit === 0
      ? ['Chưa VĐV nào có đơn vị, không tách được. Gán đơn vị ở tab Đăng ký.']
      : outlook.crowded.map((unit) => `Đơn vị ${unit.name} có ${unit.count} VĐV, nhiều hơn số bảng: sẽ có bảng có VĐV cùng đơn vị.`);
  if (messages.length === 0) return null;
  return (
    <Flex vertical gap="small">
      {messages.map((text) => (
        <Alert key={text} type="warning" showIcon message={text} />
      ))}
    </Flex>
  );
}
