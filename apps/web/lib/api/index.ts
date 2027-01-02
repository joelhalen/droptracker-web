/**
 * Server-side Web API v1 client used by the BFF (Server Components and Route
 * Handlers). The browser never calls the Web API directly — only Next.js.
 *
 * This barrel re-assembles the single `api` facade out of the per-domain
 * modules in this directory, and re-exports the shared error helpers and the
 * hand-authored response types so `@/lib/api` keeps its original public shape.
 */
import { leaderboardsApi } from "./leaderboards";
import { playersApi } from "./players";
import { sitesApi } from "./sites";
import { pageLayoutsApi } from "./page-layouts";
import { groupsApi } from "./groups";
import { pluginConfigApi } from "./plugin-config";
import { eventsApi } from "./events";
import { eventTasksApi } from "./event-tasks";
import { eventMembershipApi } from "./event-membership";
import { eventDiscordApi } from "./event-discord";
import { eventPotApi } from "./event-pot";
import { groupBankApi } from "./group-bank";
import { pvpApi } from "./pvp";
import { groupAuditApi } from "./group-audit";
import { groupStatsApi } from "./group-stats";
import { groupRolesApi } from "./group-roles";
import { eventPointsApi } from "./event-points";
import { lootboardApi } from "./lootboard";
import { announcementsApi } from "./announcements";
import { docsApi } from "./docs";
import { redirectsApi } from "./redirects";
import { adminWidgetApi } from "./admin-widget";
import { statusApi } from "./status";
import { toolsApi } from "./tools";
import { platformApi } from "./platform";
import { devApi } from "./dev";
import { itemValuesApi } from "./item-values";
import { accountApi } from "./account";
import { searchApi } from "./search";
import { npcsApi } from "./npcs";
import { manualSubmissionsApi } from "./manual-submissions";
import { groupPointsApi } from "./group-points";
import { subscriptionsApi } from "./subscriptions";
import { layoutsApi } from "./layouts";
import { adminApi } from "./admin";
import { discordRelayApi } from "./discord-relay";
import { badgesApi } from "./badges";
import { adminDashboardApi } from "./admin-dashboard";
import { supportApi } from "./support";
import { chatApi } from "./chat";
import { staffApi } from "./staff";
import { fileTransfersApi } from "./file-transfers";
import { noticesApi } from "./notices";
import { feedbackApi } from "./feedback";
import { eventConquestApi } from "./event-conquest";
import { testerBuildsApi } from "./tester-builds";
import { dataRemovalApi } from "./data-removal";
import { apiAccessApi } from "./api-access";
import { botProfileApi } from "./bot-profile";
import { siteReviewApi } from "./site-review";
import { rankRolesApi } from "./rank-roles";
import { wrappedApi } from "./wrapped";
import { platformInfraApi } from "./platform-infra";
import { lootboardSeasonsApi } from "./lootboard-seasons";
import { discordServerApi } from "./discord-server";
import { applicationsApi } from "./applications";
import { guildTrackerApi } from "./guildtracker";

export const api = {
  ...leaderboardsApi,
  ...discordRelayApi,
  ...dataRemovalApi,
  ...apiAccessApi,
  ...playersApi,
  ...sitesApi,
  ...pageLayoutsApi,
  ...groupsApi,
  ...pluginConfigApi,
  ...eventsApi,
  ...eventTasksApi,
  ...eventMembershipApi,
  ...eventDiscordApi,
  ...eventPotApi,
  ...groupBankApi,
  ...pvpApi,
  ...groupAuditApi,
  ...groupStatsApi,
  ...groupRolesApi,
  ...eventPointsApi,
  ...lootboardApi,
  ...announcementsApi,
  ...docsApi,
  ...redirectsApi,
  ...adminWidgetApi,
  ...statusApi,
  ...toolsApi,
  ...platformApi,
  ...devApi,
  ...itemValuesApi,
  ...accountApi,
  ...searchApi,
  ...npcsApi,
  ...manualSubmissionsApi,
  ...groupPointsApi,
  ...subscriptionsApi,
  ...layoutsApi,
  ...adminApi,
  ...badgesApi,
  ...adminDashboardApi,
  ...supportApi,
  ...chatApi,
  ...staffApi,
  ...fileTransfersApi,
  ...noticesApi,
  ...feedbackApi,
  ...eventConquestApi,
  ...testerBuildsApi,
  ...botProfileApi,
  ...siteReviewApi,
  ...rankRolesApi,
  ...wrappedApi,
  ...platformInfraApi,
  ...lootboardSeasonsApi,
  ...discordServerApi,
  ...applicationsApi,
  ...guildTrackerApi,
};

export * from "./types";
export { ApiError, apiErrorCode } from "./_client";
export { playerCacheTag } from "./players";
export { resolveCacheTag } from "./npcs";
