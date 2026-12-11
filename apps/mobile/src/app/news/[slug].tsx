import { useLocalSearchParams } from 'expo-router';
import { Text } from 'react-native';
import type { PublicArticle } from '@kamito/shared';
import { Button, LoadState, Screen, s } from '../../components/ui';
import { useLocale } from '../../i18n/locale';
import { part } from '../../lib/display';
import { usePublic } from '../../lib/use-public';
import { SITE_URL } from '../../lib/api';
import { openPublicLink } from '../../lib/open-link';

export default function NewsScreen() {
  const { locale, t } = useLocale();
  const params = useLocalSearchParams<{ slug: string }>();
  const slug = Array.isArray(params.slug) ? params.slug[0] : params.slug;
  const state = usePublic<PublicArticle>(slug ? `/articles/${part(slug)}` : null);
  return (
    <Screen title={t.news} refresh={state.refresh} refreshing={state.loading && Boolean(state.data)}>
      <LoadState
        loading={state.loading}
        error={state.error}
        hasData={Boolean(state.data)}
        retry={state.refresh}
      />
      {state.data && (
        <>
          <Text style={s.title}>
            {locale === 'en' ? state.data.titleEn || state.data.title : state.data.title}
          </Text>
          <Text style={s.muted}>
            {new Date(state.data.publishedAt).toLocaleDateString(locale === 'en' ? 'en-GB' : 'vi-VN')}
          </Text>
          <Text style={s.body}>
            {locale === 'en' ? state.data.summaryEn || state.data.summary : state.data.summary}
          </Text>
          <Button
            label={t.openArticle}
            onPress={() =>
              void openPublicLink(`${SITE_URL}/${locale}/news/${part(state.data!.slug)}`, t.openFailed)
            }
          />
        </>
      )}
    </Screen>
  );
}
