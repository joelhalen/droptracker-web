/**
 * Combat achievements, quests and diaries for one player.
 *
 * The sync that writes this ships with plugin v6, published 2026-08-24, so it
 * populates for anyone who has updated. `lib/plugin-features.ts` still carries
 * the release flag and the copy an unreachable panel would show.
 *
 * The profile page now shows all of this inline, so this route exists as a
 * deep link and a full-width view for people who want only this — it reuses the
 * same browser component rather than presenting the data a second way.
 */
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { api } from "@/lib/api";
import { orNotFound } from "@/lib/fetch";
import { resolveRef } from "@/lib/entity-ref";
import { EmptyState } from "@/components/ui";
import { OsrsWindow, completionTone } from "@/components/osrs-panel";
import { CombatAchievementsBrowser } from "@/components/combat-achievements-browser";
import { DiaryBrowser } from "@/components/diary-browser";
import { SyncSettings } from "@/components/sync-settings";
import { PLUGIN_SETTINGS, stateSyncEmpty } from "@/lib/plugin-features";

export const revalidate = 60;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const ref = await resolveRef("player", id);
  if (!("id" in ref) || ref.id == null) return { title: "Achievements" };
  try {
    const player = await api.player(ref.id);
    return {
      title: `${player.name} — Achievements`,
      description: `Combat achievements, quests and diaries for ${player.name}.`,
    };
  } catch {
    return { title: "Achievements" };
  }
}

export default async function AchievementsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ref = await resolveRef("player", id);
  if (!("id" in ref) || ref.id == null) notFound();
  const playerId = ref.id;

  const player = await orNotFound(api.player(playerId));
  const data = await api.playerAchievements(playerId).catch(() => null);

  if (!data || !data.has_synced) {
    return (
      <div className="space-y-6">
        <Header name={player.name} playerId={playerId} />
        <EmptyState
          {...stateSyncEmpty(
            "Achievements",
            `${player.name} has not synced their account progress, so there is nothing to show here yet. It fills in from DropTracker plugin v6, with both of these settings on:`,
          )}
          action={<SyncSettings setting={PLUGIN_SETTINGS.syncProgress} />}
        />
      </div>
    );
  }

  const combat = data.combat_achievements;
  const quests = data.quests;
  const music = data.music;
  const questTotal = quests.finished + quests.in_progress + quests.not_started;

  return (
    <div className="space-y-6">
      <Header name={player.name} playerId={playerId} />

      <OsrsWindow
        title="Combat Achievements"
        subtitle={
          combat.tasks_completed != null && combat.total ? (
            <span className={completionTone(combat.tasks_completed, combat.total)}>
              {combat.tasks_completed}/{combat.total}
            </span>
          ) : null
        }
      >
        {combat.monsters.length === 0 ? (
          <div className="p-4">
            <EmptyState title="No combat achievement progress recorded yet" />
          </div>
        ) : (
          <CombatAchievementsBrowser combat={combat} />
        )}
      </OsrsWindow>

      <div className="space-y-6">
        <OsrsWindow title="Achievement Diaries" subtitle={`${data.diaries.length} areas`}>
          {data.diaries.length === 0 ? (
            <div className="p-4">
              <EmptyState title="No diary progress recorded yet" />
            </div>
          ) : (
            <DiaryBrowser playerId={playerId} diaries={data.diaries} />
          )}
        </OsrsWindow>

        <OsrsWindow
          title="Quests"
          subtitle={
            questTotal > 0 ? (
              <span className={completionTone(quests.finished, questTotal)}>
                {quests.finished}/{questTotal}
              </span>
            ) : null
          }
        >
          {questTotal === 0 ? (
            <div className="p-4">
              <EmptyState title="No quest progress recorded yet" />
            </div>
          ) : (
            <ul className="font-osrs divide-osrs-bronze/20 divide-y">
              <QuestRow label="Completed" value={quests.finished} tone="text-osrs-green" />
              <QuestRow label="Started" value={quests.in_progress} tone="text-osrs-gold-bright" />
              <QuestRow label="Not started" value={quests.not_started} tone="text-osrs-red" />
            </ul>
          )}
        </OsrsWindow>

        {music && music.unlocked != null && music.total ? (
          <OsrsWindow
            title="Music Tracks"
            subtitle={
              <span className={completionTone(music.unlocked, music.total)}>
                {music.unlocked}/{music.total}
              </span>
            }
          >
            <ul className="font-osrs divide-osrs-bronze/20 divide-y">
              <QuestRow label="Unlocked" value={music.unlocked} tone="text-osrs-green" />
              <QuestRow
                label="Still to unlock"
                value={Math.max(0, music.total - music.unlocked)}
                tone="text-osrs-red"
              />
            </ul>
          </OsrsWindow>
        ) : null}
      </div>

      {data.last_synced && (
        <p className="text-osrs-parchment-dark/50 text-xs">
          Last synced {new Date(data.last_synced).toLocaleString()}
        </p>
      )}
    </div>
  );
}

function QuestRow({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <li className="flex items-baseline justify-between px-3 py-1.5 text-sm">
      <span className="text-osrs-parchment-dark/70">{label}</span>
      <span className={`tabular-nums ${tone}`}>{value.toLocaleString()}</span>
    </li>
  );
}

function Header({ name, playerId }: { name: string; playerId: number }) {
  return (
    <div>
      <Link
        href={`/players/${playerId}`}
        className="text-osrs-parchment-dark/70 hover:text-osrs-gold-bright text-sm transition-colors"
      >
        ← {name}
      </Link>
      <h1 className="heading-rule mt-1 text-2xl font-bold">Achievements</h1>
    </div>
  );
}
