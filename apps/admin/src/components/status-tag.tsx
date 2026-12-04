import { Tag, type TagProps } from 'antd';

interface StatusTagProps<S extends string> extends Omit<TagProps, 'color' | 'children'> {
  status: S;
  labels: Readonly<Record<S, string>>;
  colors: Readonly<Partial<Record<S, string | undefined>>>;
}

/** A status as its label in its colour; an unknown status shows as typed, uncoloured, so a new server value never renders blank. */
export function StatusTag<S extends string>({ status, labels, colors, ...tag }: StatusTagProps<S>) {
  return <Tag {...tag} color={colors[status]}>{labels[status] ?? status}</Tag>;
}
