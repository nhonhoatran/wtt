import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { useLocale } from '../i18n/locale';
import type { ApiErrorKind } from '../lib/api';
import { useIsFocused } from 'expo-router/react-navigation';

import { colors, s } from './styles';
import { Button } from './button';
export { Button } from './button';
export { colors, s } from './styles';

export function Screen({
  title,
  children,
  refresh,
  refreshing = false,
  subtitle,
}: {
  title: string;
  children: ReactNode;
  refresh?: () => void;
  refreshing?: boolean;
  subtitle?: string;
}) {
  const { t } = useLocale();
  // Kept-alive tab content must not intercept touches or enter the accessibility tree.
  const focused = useIsFocused();
  return (
    <ScrollView
      pointerEvents={focused ? 'auto' : 'none'}
      aria-hidden={!focused}
      style={s.page}
      contentContainerStyle={s.content}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        refresh ? (
          <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.red} />
        ) : undefined
      }
    >
      <View style={s.between}>
        <View style={s.grow}>
          <Text accessibilityRole="header" style={s.title}>
            {title}
          </Text>
          {subtitle && <Text style={s.muted}>{subtitle}</Text>}
        </View>
        {refresh && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.refresh}
            onPress={refresh}
            style={s.pill}
          >
            <Text style={s.pillText}>↻</Text>
          </Pressable>
        )}
      </View>
      {children}
    </ScrollView>
  );
}
export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={s.section}>
      <Text accessibilityRole="header" style={s.heading}>
        {title}
      </Text>
      {children}
    </View>
  );
}
export function Notice({ text }: { text: string }) {
  return (
    <View style={s.notice}>
      <Text style={s.body} accessibilityRole="alert">
        {text}
      </Text>
    </View>
  );
}
export function Empty({ search = false }: { search?: boolean }) {
  const { t } = useLocale();
  return <Text style={[s.muted, { paddingVertical: 24 }]}>{search ? t.noResults : t.empty}</Text>;
}
export function LoadState({
  loading,
  error,
  hasData,
  retry,
}: {
  loading: boolean;
  error: ApiErrorKind | null;
  hasData: boolean;
  retry: () => void;
}) {
  const { t } = useLocale();
  if (error)
    return (
      <View style={s.notice}>
        <Text style={s.body} accessibilityRole="alert">
          {hasData
            ? t.stale
            : error === 'not_found'
              ? t.notFound
              : error === 'rate_limited'
                ? t.rateLimited
                : t.unavailable}
        </Text>
        <Button label={t.retry} onPress={retry} />
      </View>
    );
  if (loading && !hasData)
    return (
      <View style={[s.row, { padding: 24 }]}>
        <ActivityIndicator color={colors.red} />
        <Text style={s.muted}>{t.loading}</Text>
      </View>
    );
  return null;
}
export function Pills<T extends string>({
  items,
  value,
  onChange,
}: {
  items: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
      {items.map((item) => (
        <Pressable
          key={item.value}
          accessibilityRole="button"
          accessibilityState={{ selected: item.value === value }}
          onPress={() => onChange(item.value)}
          style={[s.pill, item.value === value && s.pillActive]}
        >
          <Text style={[s.pillText, item.value === value && { color: colors.white }]}>{item.label}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}
export { Search } from './search';
export { Pagination } from './pagination';
