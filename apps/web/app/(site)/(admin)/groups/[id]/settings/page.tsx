import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { GroupMemberDeathMessages, GuildTrackerCard, NotificationBlacklist, SubmitCardList } from "@droptracker/api-types";
import { api } from "@/lib/api";
import { getUser, requireGroupPermissionPage } from "@/lib/auth";
import { ConfigEditor } from "@/components/config-editor";
import { GroupIconPanel } from "@/components/group-icon-card";
import { MemberDeathMessagesReview } from "@/components/member-death-messages-review";
import {
  NotificationAlwaysListPanel,
  NotificationBlacklistPanel,
} from "@/components/notification-blacklist-card";
import { TimeframeBoardPanel } from "@/components/timeframe-board-card";
import { BoardRepostPanel } from "@/components/board-repost-card";
import { SubmitCardsPanel } from "@/components/submit-cards-card";
import { GuildTrackerPanel } from "@/components/guildtracker-card";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Group settings") };
}

type Params = Promise<{ id: string }>;

// Access is gated by the (admin)/groups/[id] layout.
export default async function GroupSettingsPage({ params }: { params: Params }) {
  const { id } = await params;
  const groupId = Number(id);
  if (!Number.isFinite(groupId)) notFound();
  await requireGroupPermissionPage(groupId, "settings.edit");
  const t = await getT();

  const noMemberMessages = (): GroupMemberDeathMessages => ({ enabled: false, members: [] });
  const [
    config,
    subscription,
    tiers,
    user,
    group,
    seasonal,
    blacklist,
    alwaysList,
    memberDeathMessages,
    memberDropMessages,
    memberClogMessages,
    memberPbMessages,
    startingValues,
    guildTracker,
    submitCards,
    pluginRelease,
  ] = await Promise.all([
    api.groupConfig(groupId),
    api.groupSubscription(groupId).catch(() => null),
    api.subscriptionTiers().catch(() => []),
    getUser(),
    // Icon lives on the public profile payload; non-critical for settings.
    api.group(groupId).catch(() => null),
    api.seasonalStatus().catch(() => ({ active: true })),
    // Best-effort: the rest of the settings page must still render if the
    // blacklist read fails, so the panel falls back to an empty list.
    api
      .groupNotificationBlacklist(groupId)
      .catch((): NotificationBlacklist => ({ entries: [], limit: 250 })),
    api
      .groupNotificationAlwaysList(groupId)
      .catch((): NotificationBlacklist => ({ entries: [], limit: 250 })),
    api.groupMemberDeathMessages(groupId, "death").catch(noMemberMessages),
    api.groupMemberDeathMessages(groupId, "drop").catch(noMemberMessages),
    api.groupMemberDeathMessages(groupId, "clog").catch(noMemberMessages),
    api.groupMemberDeathMessages(groupId, "pb").catch(noMemberMessages),
    // What a new group starts with, for "changed from default". Null until the
    // backend serves it; the editor then compares against registry defaults.
    api.groupConfigStartingValues(groupId).catch(() => null),
    // Hidden unless rolled out to this group; a failed read hides it too.
    api.groupGuildTracker(groupId).catch((): GuildTrackerCard => ({ available: false, connected: false, shared_with: [], issues: {} })),
    api.groupSubmitCards(groupId).catch((): SubmitCardList | null => null),
    // Unknown keeps settings that wait for a plugin version locked.
    api.pluginRelease().catch(() => ({ version: null })),
  ]);

  // One page, one column of sections: the editor lays out every section —
  // registry-driven or not — so the sidebar, filter box and scroll-spy cover
  // all of them. Editors that aren't config keys are handed in here, already
  // bound to their data, and the editor places them
  // (lib/group-settings-sections.ts says where).
  return (
    <div>
      <p className="text-osrs-parchment-dark/70 mb-6 text-sm">
        {t(
          "How your group looks, what it announces and where, and what it's connected to. Settings save together — make your changes, then press Save.",
        )}
      </p>
      <ConfigEditor
        groupId={groupId}
        initial={config}
        subscription={subscription}
        tiers={tiers}
        isSuperadmin={user?.is_superadmin}
        seasonalActive={seasonal.active}
        startingValues={startingValues}
        pluginVersion={pluginRelease.version}
        panelsWithContent={{
          blacklist: blacklist.entries.length > 0,
          always: alwaysList.entries.length > 0,
        }}
        hiddenSections={guildTracker.available ? [] : ["guildtracker"]}
        extras={{
          guildtrackerCard: <GuildTrackerPanel groupId={groupId} initial={guildTracker} />,
          submitCards: <SubmitCardsPanel groupId={groupId} initial={submitCards} />,
          groupIcon: <GroupIconPanel groupId={groupId} initialIconUrl={group?.icon_url} />,
          blacklist: <NotificationBlacklistPanel groupId={groupId} initial={blacklist} />,
          always: <NotificationAlwaysListPanel groupId={groupId} initial={alwaysList} />,
          timeframeBoard: <TimeframeBoardPanel groupId={groupId} />,
          lootboardRepost: <BoardRepostPanel groupId={groupId} board="lootboard" name={t("lootboard")} />,
          pvpLootboardRepost: (
            <BoardRepostPanel groupId={groupId} board="pvp_lootboard" name={t("PvP lootboard")} />
          ),
          clanLogRepost: <BoardRepostPanel groupId={groupId} board="clan_log" name="Clan Log" />,
          bankBoardRepost: <BoardRepostPanel groupId={groupId} board="bank_board" name={t("bank board")} />,
          pointsBoardRepost: (
            <BoardRepostPanel groupId={groupId} board="points_board" name={t("points board")} />
          ),
          memberDeathMessages: (
            <MemberDeathMessagesReview groupId={groupId} initial={memberDeathMessages} />
          ),
          memberDropMessages: (
            <MemberDeathMessagesReview groupId={groupId} initial={memberDropMessages} messageType="drop" />
          ),
          memberClogMessages: (
            <MemberDeathMessagesReview groupId={groupId} initial={memberClogMessages} messageType="clog" />
          ),
          memberPbMessages: (
            <MemberDeathMessagesReview groupId={groupId} initial={memberPbMessages} messageType="pb" />
          ),
        }}
      />
    </div>
  );
}
