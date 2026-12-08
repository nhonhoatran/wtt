import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { EmptyState } from '../../../../../components/common/empty-state';
import { PaginationLinks } from '../../../../../components/common/pagination-links';
import { RankingListSwitcher } from '../../../../../components/rankings/ranking-list-switcher';
import { RankingPageHeader } from '../../../../../components/rankings/ranking-page-header';
import { RankingViewSwitch } from '../../../../../components/rankings/ranking-view-switch';
import { UnitRankingAccordionList } from '../../../../../components/rankings/unit-ranking-accordion-list';
import styles from '../../../../../components/rankings/rankings.module.css';
import { format, getDictionary } from '../../../../../i18n/get-dictionary';
import { isLocale } from '../../../../../i18n/locales';
import { pickLocalized } from '../../../../../i18n/pick-localized';
import { formatFullDate } from '../../../../../lib/format-date-time';
import { getRankings, getSiteConfig, getStaticPage, getUnitRankingList, isUrlPart } from '../../../../../lib/public-data';
import { isPageParam, toQuery } from '../../../../../lib/public-query';
import { pageMetadata } from '../../../../../lib/page-metadata';

interface UnitRankingProps {
  params: Promise<{ locale: string; listCode: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The units view exists only for lists with the unit table on; the API answers null otherwise. */
async function loadUnitRanking(params: UnitRankingProps['params'], query = '') {
  const { locale, listCode } = await params;
  if (!isLocale(locale) || !isUrlPart(listCode)) notFound();
  const data = await getUnitRankingList(listCode, query);
  if (!data) notFound();
  return { locale, listCode, data, t: getDictionary(locale) };
}

export async function generateMetadata({ params }: UnitRankingProps): Promise<Metadata> {
  const { locale, listCode, data, t } = await loadUnitRanking(params);
  const name = pickLocalized(locale, data.list.name, data.list.nameEn);
  return pageMetadata(locale, `/rankings/${listCode}/units`, { title: `${t.rankings.units.title} ${name}`, description: t.rankings.metaDescription });
}

export default async function UnitRankingPage({ params, searchParams }: UnitRankingProps) {
  const query = toQuery(await searchParams, { page: isPageParam });
  const [{ locale, listCode, data, t }, overview, config] = await Promise.all([loadUnitRanking(params, query), getRankings().catch(() => null), getSiteConfig().catch(() => null)]);
  const guideSlug = config?.display?.rankingPointsGuideSlug;
  const guide = guideSlug && isUrlPart(guideSlug) ? await getStaticPage(guideSlug).catch(() => null) : null;
  const r = t.rankings;
  const base = `/${locale}/rankings/${listCode}/units`;
  const name = pickLocalized(locale, data.list.name, data.list.nameEn);
  const rule = data.aggregation === 'TOP_N' && data.topN ? format(r.units.ruleTopN, { n: data.topN }) : r.units.ruleAll;
  const options = [
    data.pairCounting === 'ONCE_PER_UNIT' ? r.units.ruleOncePerUnit : null,
    data.unitKind !== null && data.kindFallback ? r.units.ruleKindFallback : null,
    data.includeHidden === false ? r.units.ruleHiddenExcluded : null,
  ].filter(Boolean).join(' ');
  return (
    <main id="content" className="container">
      <RankingPageHeader locale={locale} t={t} name={name} updated={data.asOfDate ? format(r.updated, { date: formatFullDate(data.asOfDate, locale) }) : r.pending} guideHref={guide ? `/${locale}/pages/${guide.slug}` : null} />
      {overview && <RankingListSwitcher lists={overview.items} current={data.list} locale={locale} t={r} />}
      <RankingViewSwitch listCode={listCode} current="units" locale={locale} t={r} />
      <p className={styles.intro}>{rule} {options} {r.units.attribution}</p>
      <h2 className="result-count">{format(t.common.resultCount, { n: data.total })}</h2>
      {data.items.length ? <UnitRankingAccordionList items={data.items} label={`${r.units.title} ${name}`} locale={locale} t={t} /> : <EmptyState text={data.asOfDate ? r.units.empty : r.pending} />}
      {data.items.length > 0 && <p className={styles.snapshot}>{r.snapshotNote}</p>}
      <PaginationLinks {...data} t={t.common} hrefFor={(page) => (page > 1 ? `${base}?page=${page}` : base)} />
    </main>
  );
}
