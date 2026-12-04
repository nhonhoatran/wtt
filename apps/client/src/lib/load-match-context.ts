import { appSettingRegistry, type PUBLIC_DRAW_KINDS, type PublicBracketRound, type PublicBracketSection, type PublicDrawKind, type PublicMatchCard, type PublicMatchDetail } from '@kamito/shared';
import { getBracket, getGroups, getSiteConfig } from './public-data';

export interface MatchContext {
  /** Rounds of the knockout section holding the match; null for group matches or when the draw is unavailable. */
  rounds: PublicBracketRound[] | null;
  /** Matches of the match's own group; null outside group play or when unavailable. */
  groupMatches: PublicMatchCard[] | null;
  /** How many neighbouring matches the sidebar lists. */
  listLimit: number;
  /** The "Tóm tắt" sentence is shown (setting `public.match.showSummary`). */
  showSummary: boolean;
  /** The "Đường đến trận này" block is shown (setting `public.match.showPath`). */
  showPath: boolean;
}

const KIND_PARAM: Record<PublicDrawKind, keyof typeof PUBLIC_DRAW_KINDS> = { MAIN: 'main', QUALIFYING: 'qualifying' };

const holds = (round: PublicBracketRound | null | undefined, matchNo: number) => !!round?.matches.some((x) => x.matchNo === matchNo);

/** Rounds of the section holding the match; the third-place round is added only for its own match (it is not part of `rounds`). */
function roundsHolding(sections: PublicBracketSection[], matchNo: number): PublicBracketRound[] | null {
  for (const s of sections) {
    if (s.rounds.some((r) => holds(r, matchNo))) return s.rounds;
    if (holds(s.thirdPlace, matchNo)) return [...s.rounds, s.thirdPlace!];
  }
  return null;
}

/** Secondary data for the match page: a failure hides the related blocks instead of failing the page. */
export async function loadMatchContext(m: PublicMatchDetail): Promise<MatchContext> {
  const slug = m.event.slug;
  const [config, rounds, groupMatches] = await Promise.all([
    getSiteConfig().catch(() => null),
    m.drawKind === 'GROUP'
      ? null
      : getBracket(slug, m.subEvent.code, KIND_PARAM[m.drawKind])
          .then((bracket) => bracket ? roundsHolding(bracket.sections, m.matchNo) : null)
          .catch(() => null),
    m.drawKind === 'GROUP'
      ? getGroups(slug, m.subEvent.code)
          .then((data) => data?.groups.find((g) => g.code === m.groupCode)?.matches ?? null)
          .catch(() => null)
      : null,
  ]);
  const display = config?.display;
  return {
    rounds,
    groupMatches,
    listLimit: display?.matchRelatedLimit ?? appSettingRegistry.matchRelatedLimit.defaultValue,
    showSummary: display?.showMatchSummary ?? appSettingRegistry.matchShowSummary.defaultValue,
    showPath: display?.showMatchPath ?? appSettingRegistry.matchShowPath.defaultValue,
  };
}
