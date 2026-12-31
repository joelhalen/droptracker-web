"use client";

/**
 * The top of a player profile: their character beside a tabbed panel holding
 * everything you would flip between in game — collection log, combat
 * achievements, diaries and quests.
 *
 * Previously each of these was its own page, so seeing a player's log meant
 * leaving their profile and coming back. Putting the character next to the tabs
 * mirrors how the game presents an account and makes the profile the one place
 * you need.
 */
import { useState } from "react";
import type {
  PlayerAchievements,
  PlayerCollectionLog,
  PlayerLootTracker,
  PlayerOverview,
  Submission,
} from "@droptracker/api-types";

import { CharacterResetButton } from "@/components/character-reset-button";
import { CharacterViewer } from "@/components/character-viewer";
import { ProfileCharacter } from "@/components/profile-character";
import { LootTracker, type LootTrackerEmbed } from "@/components/loot-tracker";
import { SubmissionList } from "@/components/submission-list";
import { CollectionLogBrowser } from "@/components/collection-log-browser";
import { CombatAchievementsBrowser } from "@/components/combat-achievements-browser";
import { DiaryBrowser } from "@/components/diary-browser";
import { QuestBrowser } from "@/components/quest-browser";
import { ProfileOverview } from "@/components/profile-overview";
import { SkillsPanel } from "@/components/skills-panel";
import { SITE_IMG_BASE } from "@/lib/player-progress";
import { EmptyState } from "@/components/ui";
import { OsrsWindow, completionTone } from "@/components/osrs-panel";
import { SyncSettings } from "@/components/sync-settings";
import {
  PLUGIN_SETTINGS,
  SOON_BADGE,
  soonTitle,
  STATE_SYNC_RELEASED,
  stateSyncEmpty,
} from "@/lib/plugin-features";
import { useT } from "@/lib/i18n/areas/players";

type TabKey =
  | "overview"
  | "loot"
  | "submissions"
  | "skills"
  | "collection"
  | "combat"
  | "diaries"
  | "quests";

/**
 * What a host other than the site swaps in. The Discord Activity mounts this
 * same showcase, but its iframe has no site routes, a same-origin-only image
 * CSP, and no new tabs, so the parts that link out are injected rather than
 * branched on here. Omit it on the site.
 */
export type ProfileShowcaseEmbed = {
  loot?: LootTrackerEmbed;
  /** Replaces the site's linked submission list. */
  renderSubmissions?: (submissions: Submission[]) => React.ReactNode;
  /** Opens a collection log screenshot outside the page. */
  onOpenScreenshot?: (url: string) => void;
};

export function ProfileShowcase({
  playerId,
  playerName,
  modelFingerprint,
  modelHasPet,
  modelPinned,
  collectionLog,
  achievements,
  loot,
  submissions,
  overview,
  stats,
  badges,
  embed,
}: {
  playerId: number;
  /** Names the saved character image. */
  playerName?: string | null;
  modelFingerprint?: string | null;
  modelHasPet?: boolean;
  /** The model was sent from the plugin and stays until its owner resets it. */
  modelPinned?: boolean;
  collectionLog: PlayerCollectionLog | null;
  achievements: PlayerAchievements | null;
  loot: PlayerLootTracker | null;
  submissions: Submission[];
  /** Recent achievements, gains and skills. Omitted by a host that has no
   * way to load it; the Overview and Skills tabs are then left out. */
  overview?: PlayerOverview | null;
  /** Stat tiles, rendered under the character. Server-rendered by the page. */
  stats?: React.ReactNode;
  /** Badge icons, rendered with the character rather than in their own card. */
  badges?: React.ReactNode;
  embed?: ProfileShowcaseEmbed;
}) {
  // Collapsing gives the tab content the whole width. Off by default: the
  // character is the first thing most people come to a profile to see.
  const t = useT();
  const [panelOpen, setPanelOpen] = useState(true);

  const combat = achievements?.combat_achievements;
  const hasCombat = !!combat?.monsters.length;
  // `tabs` is the log's *structure* and comes back populated for everyone, so
  // it cannot stand in for "this player has a log" — without the has_synced
  // check an unsynced profile renders a complete, all-unobtained collection
  // log as if the player owned none of it.
  const hasLog = !!collectionLog?.has_synced && collectionLog.tabs.length > 0;
  const hasDiaries = !!achievements?.diaries.length;
  const quests = achievements?.quests;
  const questTotal = quests ? quests.finished + quests.in_progress + quests.not_started : 0;
  const hasQuests = questTotal > 0;

  const hasLoot = !!loot;
  const hasSubmissions = submissions.length > 0;
  const hasSkills = !!overview?.skills.has_data;
  // Worth opening on: something has happened on this account that we tracked.
  const hasOverview = !!overview && (overview.activity.length > 0 || hasSkills);
  const imgBase = embed?.loot?.imgBase ?? SITE_IMG_BASE;
  const links = embed?.loot?.links ?? true;

  // The overview first when there is one: it answers "what has this account
  // been up to?" in one screen. Otherwise loot, which a profile is far more
  // likely to have than a synced collection log.
  const [tab, setTab] = useState<TabKey>(
    hasOverview
      ? "overview"
      : hasLoot
        ? "loot"
      : hasSubmissions
        ? "submissions"
        : hasLog
          ? "collection"
          : hasCombat
            ? "combat"
            : hasDiaries || !hasQuests
              ? "diaries"
              : "quests",
  );

  // A sync-backed tab with nothing in it is labelled "Soon" rather than left
  // blank: the panels are built and clickable, so without the pill an empty
  // one reads as this player's data failing to load.
  const soon = STATE_SYNC_RELEASED ? undefined : SOON_BADGE;
  const soonTone = "text-osrs-parchment-dark/50";

  const diaryDone = achievements?.diaries.reduce(
    (n, area) => n + area.tiers.reduce((m, tier) => m + tier.completed, 0),
    0,
  );
  const diaryTotal = achievements?.diaries.reduce(
    (n, area) => n + area.tiers.reduce((m, tier) => m + (tier.total ?? 0), 0),
    0,
  );

  const tabs: { key: TabKey; label: string; badge?: string; tone?: string }[] = [
    ...(overview ? [{ key: "overview" as const, label: t("Overview") }] : []),
    { key: "loot", label: "Loot" },
    {
      key: "submissions",
      label: t("Submissions"),
      badge: hasSubmissions ? String(submissions.length) : undefined,
    },
    ...(overview
      ? [
          {
            key: "skills" as const,
            label: "Skills",
            badge: hasSkills ? String(overview.skills.total_level ?? "") : undefined,
          },
        ]
      : []),
    {
      key: "collection",
      label: "Collection Log",
      badge: hasLog
        ? `${(collectionLog!.slots ?? collectionLog!.obtained).toLocaleString()}/${(collectionLog!.slots_total ?? collectionLog!.total).toLocaleString()}`
        : soon,
      tone: hasLog
        ? completionTone(
            collectionLog!.slots ?? collectionLog!.obtained,
            collectionLog!.slots_total ?? collectionLog!.total,
          )
        : soonTone,
    },
    {
      key: "combat",
      label: "Combat Achievements",
      badge:
        combat?.tasks_completed != null && combat.total
          ? `${combat.tasks_completed}/${combat.total}`
          : soon,
      tone:
        combat?.tasks_completed != null && combat.total
          ? completionTone(combat.tasks_completed, combat.total)
          : soonTone,
    },
    {
      key: "diaries",
      label: "Diaries",
      badge: hasDiaries ? (diaryTotal ? `${diaryDone}/${diaryTotal}` : `${diaryDone}`) : soon,
      tone: hasDiaries
        ? diaryTotal
          ? completionTone(diaryDone ?? 0, diaryTotal)
          : undefined
        : soonTone,
    },
    {
      key: "quests",
      label: "Quests",
      badge: hasQuests ? `${quests!.finished}/${questTotal}` : soon,
      tone: hasQuests ? completionTone(quests!.finished, questTotal) : soonTone,
    },
  ];

  return (
    <section className="rise-in">
      {/* One window for the whole account. The character used to sit in its own
          card beside this one, which read as two unrelated things and left the
          tabs boxed into a narrow column. */}
      <OsrsWindow title={t("Account")}>
        <div className="lg:grid lg:grid-cols-[auto_minmax(0,1fr)]">
          <aside
            className={`border-osrs-bronze/40 relative shrink-0 border-b transition-[width] duration-200 lg:border-r lg:border-b-0 ${
              panelOpen ? "lg:w-56" : "lg:w-10"
            }`}
          >
            <button
              type="button"
              onClick={() => setPanelOpen((v) => !v)}
              aria-expanded={panelOpen}
              aria-controls="profile-character-panel"
              title={panelOpen ? t("Hide character panel") : t("Show character panel")}
              className="text-osrs-parchment-dark/70 hover:text-osrs-gold-bright flex w-full items-center gap-1.5 px-2.5 py-2 text-xs tracking-wide uppercase transition-colors"
            >
              <svg
                viewBox="0 0 16 16"
                aria-hidden
                className={`size-3.5 shrink-0 transition-transform duration-200 ${
                  panelOpen ? "" : "rotate-180"
                }`}
              >
                <path
                  d="M10 3L5 8l5 5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              {/* Collapsed, the label would not fit the rail on desktop — but on
                  mobile the rail does not exist and the word is the only clue
                  as to what this expands. */}
              <span className={panelOpen ? "" : "lg:sr-only"}>{t("Character")}</span>
            </button>

            {/* The Activity has no cookies, so its actions cannot be signed in. */}
            {modelPinned && panelOpen && !embed && <CharacterResetButton playerId={playerId} />}

            <div id="profile-character-panel" className={panelOpen ? "px-3 pb-3" : "hidden"}>
              {/* Below lg the rail is a full-width band rather than a column,
                  so the character sits BESIDE its stats there. Stacking it
                  meant a phone scrolled past a screen-height of model before
                  reaching the tabs, which is what the profile is actually for. */}
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start lg:flex-col">
                <div className="w-full sm:w-44 sm:shrink-0 lg:w-full">
                  {modelFingerprint ? (
                    // The Activity's iframe cannot download files.
                    embed ? (
                      <CharacterViewer
                        playerId={playerId}
                        fingerprint={modelFingerprint}
                        hasPet={modelHasPet ?? false}
                      />
                    ) : (
                      <ProfileCharacter
                        playerId={playerId}
                        playerName={playerName}
                        fingerprint={modelFingerprint}
                        hasPet={modelHasPet ?? false}
                      />
                    )
                  ) : (
                    <EmptyState
                      {...stateSyncEmpty(
                        "Character model",
                        t("To show your character here, the DropTracker plugin needs both of these settings on:"),
                        t,
                      )}
                      action={<SyncSettings setting={PLUGIN_SETTINGS.sendModel} />}
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-3 lg:w-full lg:flex-none">
                  {badges}
                  {stats}
                </div>
              </div>
            </div>
          </aside>

          <div className="min-w-0">
            <div className="border-osrs-bronze/40 flex flex-wrap gap-1 border-b px-2 pt-2">
              {tabs.map((tabItem) => (
                <button
                  key={tabItem.key}
                  type="button"
                  onClick={() => setTab(tabItem.key)}
                  aria-current={tab === tabItem.key}
                  className={`font-osrs rounded-t px-3 py-1.5 text-sm transition-colors ${
                    tab === tabItem.key
                      ? "bg-osrs-bronze/30 text-osrs-gold-bright"
                      : "text-osrs-parchment-dark/70 hover:bg-osrs-bronze/15"
                  }`}
                >
                  {tabItem.label}
                  {tabItem.badge && (
                    <span
                      className={`ml-2 text-xs ${tabItem.tone ?? "text-osrs-parchment-dark/60"}`}
                      title={tabItem.badge === SOON_BADGE ? soonTitle(t) : undefined}
                    >
                      {tabItem.badge === SOON_BADGE ? t(SOON_BADGE) : tabItem.badge}
                    </span>
                  )}
                </button>
              ))}
            </div>

            {tab === "overview" && overview && (
              <ProfileOverview playerId={playerId} overview={overview} embed={{ imgBase, links }} />
            )}

            {tab === "skills" &&
              overview &&
              (hasSkills ? (
                <div className="mx-auto max-w-xl p-3">
                  <SkillsPanel skills={overview.skills} gains={overview.skills.gains.week} imgBase={imgBase} />
                  {overview.skills.gains.week && overview.skills.gains.week.total > 0 && (
                    <p className="text-osrs-parchment-dark/50 mt-2 px-1 text-xs">
                      {t("Green figures are XP gained in the last 7 days.")}
                    </p>
                  )}
                </div>
              ) : (
                <Empty label="Skills" hint={t("Update to DropTracker plugin v6, with both of these settings on:")} />
              ))}

            {tab === "loot" &&
              (hasLoot ? (
                <div className="p-3">
                  <LootTracker playerId={playerId} initial={loot!} embed={embed?.loot} />
                </div>
              ) : (
                // Loot comes from submitted drops, not the account sync, so this
                // one must not send people to a plugin setting that would not
                // help — and, right now, does not exist in the shipped build.
                <div className="p-4">
                  <EmptyState
                    title={t("No loot recorded")}
                    hint={t("Drops submitted through the DropTracker plugin show up here.")}
                  />
                </div>
              ))}

            {tab === "submissions" && (
              <div className="max-h-[26rem] overflow-y-auto p-3">
                {embed?.renderSubmissions ? (
                  embed.renderSubmissions(submissions)
                ) : (
                  <SubmissionList submissions={submissions} />
                )}
              </div>
            )}

            {tab === "collection" &&
              (hasLog ? (
                <CollectionLogBrowser
                  tabs={collectionLog!.tabs}
                  details={collectionLog!.details}
                  onOpenScreenshot={embed?.onOpenScreenshot}
                />
              ) : (
                <Empty
                  label="Collection log"
                  hint={t("Update to DropTracker plugin v6 and open the collection log in game, with both of these settings on:")}
                />
              ))}

            {tab === "combat" &&
              (hasCombat ? (
                <CombatAchievementsBrowser combat={combat!} imgBase={imgBase} />
              ) : (
                <Empty
                  label="Combat achievements"
                  hint={t("Update to DropTracker plugin v6, with both of these settings on:")}
                />
              ))}

            {tab === "diaries" &&
              (hasDiaries ? (
                <DiaryBrowser playerId={playerId} diaries={achievements!.diaries} imgBase={imgBase} />
              ) : (
                <Empty
                  label="Achievement diaries"
                  hint={t("Update to DropTracker plugin v6, with both of these settings on:")}
                />
              ))}

            {tab === "quests" &&
              (hasQuests ? (
                <QuestBrowser quests={quests!} />
              ) : (
                <Empty
                  label="Quests"
                  hint={t("Update to DropTracker plugin v6, with both of these settings on:")}
                />
              ))}
          </div>
        </div>
      </OsrsWindow>
    </section>
  );
}

/** Empty state for one of the account-progress tabs. */
function Empty({ label, hint }: { label: string; hint: string }) {
  const t = useT();
  return (
    <div className="p-4">
      <EmptyState
        {...stateSyncEmpty(label, hint, t)}
        action={<SyncSettings setting={PLUGIN_SETTINGS.syncProgress} />}
      />
    </div>
  );
}
