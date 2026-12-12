import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { LocaleProvider, useLocale } from '../i18n/locale';
import { SITE_URL } from '../lib/api';
import { colors, s } from '../components/ui';
import { StaffSessionProvider } from '../features/umpire/session';

function Navigation() {
  const { locale, t, toggle } = useLocale();
  if (!SITE_URL)
    return (
      <SafeAreaView style={s.page}>
        <View style={s.content}>
          <Text style={s.title}>{t.configTitle}</Text>
          <Text style={s.body}>{t.configBody}</Text>
        </View>
      </SafeAreaView>
    );
  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.navy },
          headerTintColor: colors.white,
          headerTitle: 'VTTF',
          headerBackButtonDisplayMode: 'minimal',
          contentStyle: { backgroundColor: colors.bg },
          headerRight: () => (
            <Pressable
              onPress={toggle}
              accessibilityRole="button"
              accessibilityLabel={t.changeLanguage}
              style={{ minWidth: 48, minHeight: 48, justifyContent: 'center', alignItems: 'center' }}
            >
              <Text style={{ color: colors.white, fontWeight: '700' }}>{locale === 'vi' ? 'EN' : 'VI'}</Text>
            </Pressable>
          ),
        }}
      >
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="events/[slug]/index" />
        <Stack.Screen name="events/[slug]/schedule" />
        <Stack.Screen name="events/[slug]/matches/index" />
        <Stack.Screen name="events/[slug]/matches/[matchNo]" />
        <Stack.Screen name="events/[slug]/draws" />
        <Stack.Screen name="events/[slug]/groups" />
        <Stack.Screen name="rankings/[code]" />
        <Stack.Screen name="players/[slug]" />
        <Stack.Screen name="players/[slug]/results" />
        <Stack.Screen name="news/[slug]" />
        <Stack.Screen name="umpire/matches/[id]" />
      </Stack>
    </>
  );
}
export default function Layout() {
  return (
    <SafeAreaProvider>
      <LocaleProvider>
        <StaffSessionProvider><Navigation /></StaffSessionProvider>
      </LocaleProvider>
    </SafeAreaProvider>
  );
}
