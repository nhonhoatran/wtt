import { Module } from '@nestjs/common';
import { AuditModule } from './common/audit/audit.module.js';
import { AppConfigModule } from './common/config/app-config.module.js';
import { LoggerModule } from './common/logger/logger.module.js';
import { AuditLogsModule } from './modules/audit-logs/audit-logs.module.js';
import { DashboardModule } from './modules/dashboard/dashboard.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { EventsModule } from './modules/events/events.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { MediaModule } from './modules/media/media.module.js';
import { CommittedWriteModule } from './common/write/committed-write.module.js';
import { PrismaModule } from './modules/prisma/prisma.module.js';
import { QueueModule } from './modules/queue/queue.module.js';
import { AppSettingsModule } from './modules/settings/app-settings.module.js';
import { StorageModule } from './modules/storage/storage.module.js';
import { SubEventsModule } from './modules/sub-events/sub-events.module.js';
import { UsersModule } from './modules/users/users.module.js';
import { CategoriesModule } from './modules/categories/categories.module.js';
import { DisciplinesModule } from './modules/disciplines/disciplines.module.js';
import { EventTypesModule } from './modules/event-types/event-types.module.js';
import { GroupScoringRulesModule } from './modules/group-scoring-rules/group-scoring-rules.module.js';
import { MatchFormatsModule } from './modules/match-formats/match-formats.module.js';
import { TiersModule } from './modules/tiers/tiers.module.js';
import { UnitsModule } from './modules/units/units.module.js';
import { VenuesModule } from './modules/venues/venues.module.js';
import { EntriesModule } from './modules/entries/entries.module.js';
import { EventPlayersModule } from './modules/event-players/event-players.module.js';
import { TeamsModule } from './modules/teams/teams.module.js';
import { PairsModule } from './modules/pairs/pairs.module.js';
import { MembershipsModule } from './modules/memberships/memberships.module.js';
import { PublicMembershipsModule } from './modules/public-account/memberships/public-memberships.module.js';
import { PlayersModule } from './modules/players/players.module.js';
import { ImportsModule } from './modules/imports/imports.module.js';
import { ExportsModule } from './modules/exports/exports.module.js';
import { DrawsModule } from './modules/draws/draws.module.js';
import { GroupsModule } from './modules/groups/groups.module.js';
import { MatchesModule } from './modules/matches/matches.module.js';
import { OfficialsModule } from './modules/officials/officials.module.js';
import { LiveScoringModule } from './modules/live-scoring/live-scoring.module.js';
import { MatchResultsModule } from './modules/match-results/match-results.module.js';
import { SchedulingModule } from './modules/scheduling/scheduling.module.js';
import { SessionsModule } from './modules/sessions/sessions.module.js';
import { RevalidationModule } from './modules/revalidation/revalidation.module.js';
import { RankingJobsModule } from './modules/ranking-jobs/ranking-jobs.module.js';
import { RankingRecomputeModule } from './modules/ranking-jobs/ranking-recompute.module.js';
import { RankingListsModule } from './modules/ranking-lists/ranking-lists.module.js';
import { RankingPointsModule } from './modules/ranking-points/ranking-points.module.js';
import { RankingRulesModule } from './modules/ranking-rules/ranking-rules.module.js';
import { RankingSnapshotsModule } from './modules/ranking-snapshots/ranking-snapshots.module.js';
import { PublicCompetitionModule } from './modules/public-competition/public-competition.module.js';
import { PublicEventsModule } from './modules/public-events/public-events.module.js';
import { PublicRankingsModule } from './modules/public-rankings/public-rankings.module.js';
import { PublicPlayersModule } from './modules/public-players/public-players.module.js';
import { PublicContentModule } from './modules/public-content/public-content.module.js';
import { ContentModule } from './modules/content/content.module.js';
import { PublicAuthModule } from './modules/public-auth/public-auth.module.js';
import { PublicClaimsModule } from './modules/public-account/claims/public-claims.module.js';
import { PublicRegistrationsModule } from './modules/public-account/registrations/public-registrations.module.js';
import { PublicAccountMatchesModule } from './modules/public-account/matches/public-account-matches.module.js';
import { AdminPlayerClaimsModule } from './modules/online-registration-admin/claims/admin-player-claims.module.js';
import { AdminRegistrationsModule } from './modules/online-registration-admin/registrations/admin-registrations.module.js';

@Module({
  imports: [
    AppConfigModule,
    LoggerModule,
    PrismaModule,
    QueueModule,
    RevalidationModule,
    CommittedWriteModule,
    StorageModule,
    AuditModule,
    AppSettingsModule,
    AuthModule,
    HealthModule,
    UsersModule,
    AuditLogsModule,
    DashboardModule,
    MediaModule,
    EventsModule,
    SubEventsModule,
    TiersModule,
    UnitsModule,
    EventTypesModule,
    CategoriesModule,
    DisciplinesModule,
    MatchFormatsModule,
    GroupScoringRulesModule,
    VenuesModule,
    PlayersModule,
    MembershipsModule,
    PairsModule,
    EntriesModule,
    TeamsModule,
    EventPlayersModule,
    ImportsModule,
    ExportsModule,
    MatchesModule,
    OfficialsModule,
    SessionsModule,
    SchedulingModule,
    DrawsModule,
    GroupsModule,
    MatchResultsModule,
    LiveScoringModule,
    PublicCompetitionModule,
    PublicEventsModule,
    PublicRankingsModule,
    PublicPlayersModule,
    PublicContentModule,
    ContentModule,
    PublicAuthModule,
    PublicClaimsModule,
    PublicRegistrationsModule,
    PublicMembershipsModule,
    PublicAccountMatchesModule,
    AdminPlayerClaimsModule,
    AdminRegistrationsModule,
    RankingJobsModule,
    RankingRecomputeModule,
    RankingListsModule,
    RankingRulesModule,
    RankingPointsModule,
    RankingSnapshotsModule,
  ],
})
export class AppModule {}
