import { TextInput, View } from 'react-native';
import { useLocale } from '../i18n/locale';
import { colors, s } from './styles';
import { Button } from './button';

export function Search({
  value,
  onChange,
  onSubmit,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  placeholder: string;
}) {
  const { t } = useLocale();
  return (
    <View style={s.row}>
      <TextInput
        accessibilityLabel={placeholder}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        value={value}
        onChangeText={onChange}
        onSubmitEditing={onSubmit}
        returnKeyType="search"
        maxLength={100}
        style={s.search}
      />
      <Button label={t.search} onPress={onSubmit} />
    </View>
  );
}
