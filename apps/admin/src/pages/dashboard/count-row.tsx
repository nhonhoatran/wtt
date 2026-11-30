import { Flex, Tag, Typography } from 'antd';
import { Link } from 'react-router';

export interface CountRowProps {
  label: string;
  unit: string;
  count: number | undefined;
  /** In-app route (router link). */
  to?: string;
}

/** One line of a dashboard card: what waits for someone, with its count; a zero is shown the same way. */
export function CountRow({ label, unit, count, to }: CountRowProps) {
  return (
    <Flex justify="space-between" align="center" gap="small">
      {to ? <Link to={to}>{label}</Link> : <Typography.Text>{label}</Typography.Text>}
      <Tag color="gold">{`${count ?? 0} ${unit}`}</Tag>
    </Flex>
  );
}
