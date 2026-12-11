import { Text, View } from 'react-native';
import { useLocale } from '../i18n/locale';
import { s } from './styles';
import { Button } from './button';

export function Pagination({
  page,
  pageSize,
  total,
  onChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  onChange: (page: number) => void;
}) {
  const { t } = useLocale();
  if (total <= pageSize) return null;
  return (
    <View style={s.between}>
      <Button label={t.previous} disabled={page <= 1} onPress={() => onChange(page - 1)} />
      <Text style={s.muted}>
        {t.page} {page}/{Math.ceil(total / pageSize)}
      </Text>
      <Button label={t.next} disabled={page * pageSize >= total} onPress={() => onChange(page + 1)} />
    </View>
  );
}
