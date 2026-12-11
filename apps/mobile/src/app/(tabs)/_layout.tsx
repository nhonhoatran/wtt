import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import { useLocale } from '../../i18n/locale';
import { colors } from '../../components/ui';
import { useUmpireCopy } from '../../features/umpire/copy';

export default function TabLayout() {
  const { t } = useLocale();
  const umpire = useUmpireCopy();
  const tabs = [
    { name: 'index', title: t.home, icon: 'home-outline' },
    { name: 'events', title: t.events, icon: 'calendar-outline' },
    { name: 'rankings', title: t.rankings, icon: 'podium-outline' },
    { name: 'players', title: t.players, icon: 'people-outline' },
    { name: 'umpire', title: umpire.umpire, icon: 'clipboard-outline' },
  ] as const;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.red,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
      }}
    >
      {tabs.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: tab.title,
            tabBarIcon: ({ color, size }) => (
              <Ionicons name={tab.icon as keyof typeof Ionicons.glyphMap} color={String(color)} size={size} />
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
