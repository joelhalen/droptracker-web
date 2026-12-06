"use client";

import { useState } from "react";
import type { NotificationPrefs } from "@droptracker/api-types";
import { savePlayerNotificationPrefs } from "@/app/(site)/(dashboard)/settings/actions";
import { getErrorMessage } from "@/lib/errors";
import { Alert } from "@/components/ui";
import { useT } from "@/lib/i18n/areas/account";
import { rich } from "@/lib/i18n";

/**
 * Per-account toggles for in-game (RuneLite plugin) notifications: event
 * notifications plus the routine "Drop processed" chat line. Types come from
 * the server, so new notification types show up here without a frontend
 * change. Each toggle applies immediately (AccountVisibility pattern).
 * Task-progress pop-ups are deliberately not listed — that mute switch lives
 * in the plugin config. Drop confirmations are the one exception that exists
 * in both places: plugin 6.0.10+ sends its own setting, which wins, and this
 * one covers older builds.
 */
export function EventNotificationPrefs({ initial }: { initial: NotificationPrefs }) {
  const t = useT();
  const [data, setData] = useState(initial);
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (data.players.length === 0 || data.types.length === 0) return null;

  const toggle = async (playerId: number, typeKey: string, enabled: boolean) => {
    setError(null);
    setPendingKey(`${playerId}:${typeKey}`);
    const player = data.players.find((p) => p.id === playerId);
    if (!player) return;
    try {
      setData(await savePlayerNotificationPrefs(playerId, { ...player.prefs, [typeKey]: enabled }));
    } catch (err) {
      setError(getErrorMessage(err, t("Couldn't update that preference. Please try again.")));
    } finally {
      setPendingKey(null);
    }
  };

  return (
    <section className="space-y-3">
      <h2 className="heading-rule text-osrs-gold mb-3 pb-1 text-lg font-semibold">
        {t("In-game notifications")}
      </h2>
      <p className="text-osrs-parchment-dark/60 text-xs">
        {rich(
          t,
          "Choose what each account sees in RuneLite: event updates (task completions, lead changes, board turns) and the “Drop processed” chat line you get when a drop is sent to your group. Requires the DropTracker plugin with the API enabled. Whether anything shows at all, and whether teammates' task <em>progress</em> pops up, is set in the plugin's own settings. Changes apply immediately.",
          { em: (c) => <em>{c}</em> },
        )}
      </p>
      <p className="text-osrs-parchment-dark/60 text-xs">
        {rich(
          t,
          "Newer plugin versions have their own <strong>Drop confirmations</strong> setting. If your plugin has it, that setting is used instead of the one here.",
          { strong: (c) => <strong>{c}</strong> },
        )}
      </p>
      <ul className="space-y-3">
        {data.players.map((p) => (
          <li key={p.id} className="border-osrs-bronze/30 rounded border px-3 py-2">
            <span className="mb-2 block text-sm font-medium">{p.name}</span>
            <div className="grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2">
              {data.types.map((type) => {
                const busy = pendingKey === `${p.id}:${type.key}`;
                return (
                  <label
                    key={type.key}
                    className={`flex items-center gap-2 ${busy ? "opacity-50" : "cursor-pointer"}`}
                  >
                    <input
                      type="checkbox"
                      disabled={pendingKey !== null}
                      checked={p.prefs[type.key] ?? true}
                      onChange={(e) => toggle(p.id, type.key, e.target.checked)}
                      className="size-4"
                    />
                    <span className="text-sm">{busy ? t("Saving…") : type.label}</span>
                  </label>
                );
              })}
            </div>
          </li>
        ))}
      </ul>
      {error && <Alert variant="error">{error}</Alert>}
    </section>
  );
}
