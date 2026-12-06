/**
 * Plugin features the website renders before the plugin can feed them.
 *
 * Account progress sync — the collection log, combat achievements, diaries,
 * quests and the character model — is written by the plugin's state sync,
 * which ships in v6. v6.0 was published on the Plugin Hub on 2026-08-24, so
 * the switch below is on and every panel shows its own real instruction.
 *
 * Keep the mechanism: while a feature is built here but unreachable in the
 * published build, an empty state that says "enable this in the plugin" names
 * a setting that does not exist for the reader, so it reads as a bug in their
 * client rather than a release that has not landed. Flip the flag back off
 * (or add another) if that situation recurs.
 *
 * Nothing here hides data — it only changes what the *empty* case says and
 * marks the tabs and links that lead to it.
 *
 * Judge a release by what the Plugin Hub actually serves, not by the plugin
 * repo's master, which runs ahead of it — and not by the hub's pinned commit
 * either, which ran three days ahead of the published 6.0 build:
 *
 *   curl -s https://raw.githubusercontent.com/runelite/plugin-hub/master/plugins/droptracker
 */
// i18n-area: players
import { msg, type Translator } from "@/lib/i18n";

/** Is the plugin release that feeds account progress sync actually out? */
export const STATE_SYNC_RELEASED = true;

/** The plugin release that turns account progress sync on. */
export const STATE_SYNC_PLUGIN_VERSION = "v6";

/**
 * The plugin settings account progress sync depends on, named exactly as the
 * plugin's config panel shows them. Copy that paraphrases a setting sends
 * people looking for one that does not exist. All three live in the plugin's
 * "Advanced" section, which starts collapsed.
 *
 * `useApi` is the one people are missing. It is off by default, because
 * RuneLite makes connections to third-party servers opt-in, and without it the
 * plugin sends no progress and no model at all: it only posts its submissions
 * through Discord. The other two are on by default. On 2026-09-10 about a third
 * of active players (1,264 of 3,796 with drops that week) had the API off, and
 * about 1% of them had ever synced.
 */
export const PLUGIN_SETTINGS = {
  useApi: "Use API",
  /** Collection log, combat achievements, diaries and quests. */
  syncProgress: "Sync account progress",
  /** The 3D character model. PB gear rides the PB submission and needs no API. */
  sendModel: "Send character model & gear",
} as const;

/** Pill text for a tab or link whose panel cannot have data yet. */
export const SOON_BADGE = msg("Soon");

/**
 * Tooltip behind that pill — the pill alone does not say *why*.
 * @param t Translator; English (byte-identical) without it.
 */
export function soonTitle(t?: Translator): string {
  if (t) return t("Ships with DropTracker plugin {version}, which is not released yet", { version: STATE_SYNC_PLUGIN_VERSION });
  return `Ships with DropTracker plugin ${STATE_SYNC_PLUGIN_VERSION}, which is not released yet`;
}

/** The English tooltip; render `soonTitle(t)` where a translator is in scope. */
export const SOON_TITLE = soonTitle();

/**
 * The released-state title for each panel label callers pass, as whole
 * sentences so a translation can inflect it; other labels fall back to
 * "No {label} recorded".
 */
const EMPTY_TITLES: Record<string, string> = {
  "Character model": msg("No character model recorded"),
  Achievements: msg("No achievements recorded"),
  "Collection log": msg("No collection log recorded"),
  Skills: msg("No skills recorded"),
  "Combat achievements": msg("No combat achievements recorded"),
  "Achievement diaries": msg("No achievement diaries recorded"),
  Quests: msg("No quests recorded"),
};

/**
 * Empty-state copy for one account progress panel.
 *
 * Before the release the copy is uniform and points at the update; after it,
 * each caller's own instruction takes over, because "how do I fill this in?"
 * differs per panel (the collection log also needs opening in game).
 *
 * @param label   The panel, sentence-cased: "Collection log sync".
 * @param hint    What to tell people once the release is out.
 * @param t       Translator; English (byte-identical) without it.
 */
export function stateSyncEmpty(
  label: string,
  hint: string,
  t?: Translator,
): { title: string; hint: string } {
  if (t) {
    if (STATE_SYNC_RELEASED) {
      const whole = EMPTY_TITLES[label];
      return {
        title: whole ? t(whole) : t("No {label} recorded", { label: t(label).toLowerCase() }),
        hint,
      };
    }
    return {
      title: t("{label} coming soon", { label: t(label) }),
      hint: t(
        "Account progress sync ships with DropTracker plugin {version}, which is not released yet. There is nothing to switch on in the meantime — this fills in on its own once the update is out.",
        { version: STATE_SYNC_PLUGIN_VERSION },
      ),
    };
  }
  if (STATE_SYNC_RELEASED) return { title: `No ${label.toLowerCase()} recorded`, hint };
  return {
    title: `${label} coming soon`,
    hint: `Account progress sync ships with DropTracker plugin ${STATE_SYNC_PLUGIN_VERSION}, which is not released yet. There is nothing to switch on in the meantime — this fills in on its own once the update is out.`,
  };
}
