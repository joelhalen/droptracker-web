"use client";

import { useEffect, useState } from "react";
import type {
  AnnouncementAudience,
  AnnouncementAudiencePreview,
} from "@droptracker/api-types";
import { previewAnnouncementAudience } from "@/app/(site)/(admin)/groups/[id]/announcements/actions";
import { hasAudienceFilter, versionInputOk } from "@/lib/announcement-audience";
import { useT } from "@/lib/i18n/areas/groups";

/**
 * "Who gets it" for an in-game announcement: optional filters a member has to
 * pass all of, with a live count, since a message can't be recalled. The rules
 * live in the backend (`services/announcement_audience.py`), which also does
 * the counting.
 */
export function AnnouncementAudienceFields({
  groupId,
  isGlobal,
  pluginVersion,
  value,
  onChange,
  fieldClass,
}: {
  groupId: number;
  /** The global group: every player, so "leaders" are any clan's. */
  isGlobal: boolean;
  /** The current plugin release, for the "outdated only" shortcut. */
  pluginVersion: string | null;
  value: AnnouncementAudience;
  onChange: (next: AnnouncementAudience) => void;
  fieldClass: string;
}) {
  const t = useT();
  const [count, setCount] = useState<AnnouncementAudiencePreview | null>(null);
  const [error, setError] = useState<string | null>(null);

  const belowOk = versionInputOk(value.version_below);
  const atLeastOk = versionInputOk(value.version_at_least);
  const key = JSON.stringify(value);

  useEffect(() => {
    setCount(null);
    setError(null);
    if (!belowOk || !atLeastOk) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      previewAnnouncementAudience(groupId, JSON.parse(key) as AnnouncementAudience)
        .then((r) => {
          if (cancelled) return;
          if (r.ok) setCount(r.preview);
          else setError(r.message);
        })
        .catch(() => !cancelled && setError(t("Couldn't count the players right now.")));
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [groupId, key, belowOk, atLeastOk, t]);

  const set = (patch: Partial<AnnouncementAudience>) => onChange({ ...value, ...patch });
  const label = "text-osrs-parchment-dark/70";

  return (
    <fieldset className="border-osrs-bronze/20 space-y-3 rounded border p-3">
      <legend className="text-osrs-gold px-1 text-sm font-semibold">{t("Who gets it in game")}</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid content-start gap-1 text-xs">
          <span className={label}>{t("Role")}</span>
          <select
            value={value.leaders ?? ""}
            onChange={(e) =>
              set({ leaders: (e.target.value || null) as AnnouncementAudience["leaders"] })
            }
            className={fieldClass}
          >
            <option value="">{t("Everyone")}</option>
            <option value="leaders">
              {isGlobal ? t("Owners and admins of any clan") : t("Clan owner and admins")}
            </option>
            <option value="owner">{isGlobal ? t("Owners of any clan") : t("Clan owner only")}</option>
          </select>
        </label>
        <label className="grid content-start gap-1 text-xs">
          <span className={label}>{t("Discord account")}</span>
          <select
            value={value.discord ?? ""}
            onChange={(e) =>
              set({ discord: (e.target.value || null) as AnnouncementAudience["discord"] })
            }
            className={fieldClass}
          >
            <option value="">{t("Linked or not")}</option>
            <option value="linked">{t("Linked to Discord")}</option>
            <option value="not_linked">{t("Not linked to Discord")}</option>
          </select>
        </label>
        {isGlobal && (
          <label className="grid content-start gap-1 text-xs sm:col-span-2">
            <span className={label}>{t("Clan membership")}</span>
            <select
              value={value.clan ?? ""}
              onChange={(e) =>
                set({ clan: (e.target.value || null) as AnnouncementAudience["clan"] })
              }
              className={fieldClass}
            >
              <option value="">{t("In a clan or not")}</option>
              <option value="in_clan">{t("In a clan on DropTracker")}</option>
              <option value="no_clan">{t("Not in any clan")}</option>
            </select>
          </label>
        )}
        <label className="grid content-start gap-1 text-xs">
          <span className={label}>{t("Plugin older than")}</span>
          <input
            value={value.version_below ?? ""}
            onChange={(e) => set({ version_below: e.target.value })}
            placeholder={pluginVersion ?? "6.1.50"}
            maxLength={16}
            aria-invalid={!belowOk}
            className={fieldClass}
          />
        </label>
        <label className="grid content-start gap-1 text-xs">
          <span className={label}>{t("Plugin at least")}</span>
          <input
            value={value.version_at_least ?? ""}
            onChange={(e) => set({ version_at_least: e.target.value })}
            placeholder={pluginVersion ?? "6.1.50"}
            maxLength={16}
            aria-invalid={!atLeastOk}
            className={fieldClass}
          />
        </label>
      </div>
      {(!belowOk || !atLeastOk) && (
        <p className="text-xs text-red-400">{t("Plugin versions look like 6.1.50.")}</p>
      )}
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {pluginVersion && (
          <button
            type="button"
            onClick={() => set({ version_below: pluginVersion, version_at_least: null })}
            className="text-osrs-gold-bright hover:underline"
          >
            {t("Only outdated plugins (older than {version})", { version: pluginVersion })}
          </button>
        )}
        {hasAudienceFilter(value) && (
          <button
            type="button"
            onClick={() => onChange({})}
            className="text-osrs-parchment-dark/70 hover:text-osrs-gold-bright"
          >
            {t("Clear filters")}
          </button>
        )}
      </div>
      <div className="text-xs" aria-live="polite">
        {error ? (
          <span className="text-red-400">{error}</span>
        ) : count ? (
          <>
            <p>
              {t("Goes to {recipients} of {members} players.", {
                recipients: count.recipients.toLocaleString(),
                members: count.members.toLocaleString(),
              })}
            </p>
            {count.unknown_version > 0 && (
              <p className="text-osrs-parchment-dark/60 mt-1">
                {t(
                  "{count} more are left out because we haven't seen which plugin version they run.",
                  { count: count.unknown_version.toLocaleString() },
                )}
              </p>
            )}
          </>
        ) : belowOk && atLeastOk ? (
          <span className="text-osrs-parchment-dark/50">{t("Counting players…")}</span>
        ) : null}
      </div>
      <p className="text-osrs-parchment-dark/60 text-xs leading-relaxed">
        {t(
          "Players must match every filter you set. This only limits the in-game message: the post on the site and in Discord stays visible to everyone.",
        )}
      </p>
    </fieldset>
  );
}
