"use client";

import { useEffect, useState, useTransition } from "react";
import type { AccountSettings } from "@droptracker/api-types";
import { saveSettings, setMainAccount, setPlayerHidden } from "@/app/(site)/(dashboard)/settings/actions";
import { getErrorMessage } from "@/lib/errors";
import { msg, rich } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/account";
import { viewerZone } from "@/components/local-time";
import { Alert, Button } from "@/components/ui";
import { GpInput } from "@/components/gp-input";
import {
  formatRecapAccounts,
  parseRecapAccounts,
  type RecapAccountsMode,
} from "@/lib/recap-accounts";

type ToggleKey = Exclude<
  keyof AccountSettings,
  | "players"
  | "dm_min_value"
  | "supporter_entitlements"
  | "dm_delivery_issue"
  | "recap_timezone"
  | "recap_accounts"
  | "main_player_id"
  | "main_account_available"
>;

const PRIVACY_TOGGLES: { key: ToggleKey; label: string; help: string }[] = [
  {
    key: "hidden",
    label: msg("Hide me everywhere"),
    help: msg("Remove all my accounts from public leaderboards, search, profiles, and the live drop feed."),
  },
];

const NOTIFICATION_TOGGLES: { key: ToggleKey; label: string; help: string }[] = [
  {
    key: "global_ping",
    label: msg("Ping me in the global server"),
    help: msg("@-mention me when my submissions are posted in the DropTracker Discord."),
  },
  {
    key: "group_ping",
    label: msg("Ping me in my groups"),
    help: msg("@-mention me when my submissions are posted in my groups' Discord servers."),
  },
  {
    key: "never_ping",
    label: msg("Never ping me"),
    help: msg("Never @-mention me anywhere (overrides both options above)."),
  },
  {
    key: "dm_account_changes",
    label: msg("DM me on account name changes"),
    help: msg("Send me a Discord DM when a name change is detected on one of my accounts."),
  },
  {
    key: "dm_monthly_recap",
    label: msg("DM me my monthly recap"),
    help: msg("Send my recap card on the 1st of each month, covering the month just ended. Everyone gets their first one automatically — this keeps them coming."),
  },
];

/** Supporter perk: per-type DMs for the user's own submissions. */
const SUBMISSION_DM_TOGGLES: { key: ToggleKey; label: string }[] = [
  { key: "dm_drops", label: msg("Drops") },
  { key: "dm_pbs", label: msg("Personal bests") },
  { key: "dm_clogs", label: msg("Collection log slots") },
  { key: "dm_cas", label: msg("Combat achievements") },
  { key: "dm_pets", label: msg("Pets") },
  { key: "dm_quests", label: msg("Quest completions") },
  { key: "dm_diaries", label: msg("Achievement diaries") },
  { key: "dm_deaths", label: msg("Deaths") },
  { key: "dm_levels", label: msg("Level ups") },
];

export function SettingsForm({ initial }: { initial: AccountSettings }) {
  const t = useT();
  const [settings, setSettings] = useState(initial);
  const [pending, startTransition] = useTransition();
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [zone, setZone] = useState(initial.recap_timezone);

  /* Seed the recap timezone from the browser the first time someone opens this
     page, so "midnight" means their midnight without anyone being asked to pick
     a zone from a list. Only ever written when unset — a later visit from a
     different machine (or on holiday) must not silently move their recap.
     Failure is ignored on purpose: an unset zone falls back to UTC, which is a
     worse time of day, not a broken feature. */
  useEffect(() => {
    if (initial.recap_timezone) return;
    const detected = viewerZone();
    if (!detected) return;
    setZone(detected);
    setSettings((s) => ({ ...s, recap_timezone: detected }));
    saveSettings({ recap_timezone: detected }).catch(() => {});
  }, [initial.recap_timezone]);

  // supporter_entitlements is read-only server state, and dm_delivery_issue
  // is dismiss-only (patched separately) — neither belongs in the form patch.
  const {
    players: _initialPlayers,
    supporter_entitlements: _initialEnts,
    dm_delivery_issue: _initialDmIssue,
    recap_timezone: _initialZone,
    ...initialToggles
  } = initial;
  const {
    players,
    supporter_entitlements: supporterEnts,
    dm_delivery_issue: _dmIssue,
    // Saved on detection, not by this form — leaving it in the patch would
    // light up the Save button the moment the page seeded a zone.
    recap_timezone: _zone,
    ...toggles
  } = settings;
  const dirty = JSON.stringify(toggles) !== JSON.stringify(initialToggles);
  const canDm = Boolean(supporterEnts?.dm_submissions);

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      try {
        await saveSettings(toggles);
        setSaved(true);
        setTimeout(() => setSaved(false), 2000);
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't save your settings. Please try again.")));
      }
    });
  };

  const renderToggle = (item: { key: ToggleKey; label: string; help: string }) => (
    <label key={item.key} className="flex cursor-pointer items-start gap-3">
      <input
        type="checkbox"
        checked={settings[item.key]}
        onChange={(e) => setSettings((s) => ({ ...s, [item.key]: e.target.checked }))}
        className="mt-1 size-4"
      />
      <span>
        <span className="block text-sm font-medium">{t(item.label)}</span>
        <span className="text-osrs-parchment-dark/60 block text-xs">{t(item.help)}</span>
      </span>
    </label>
  );

  const renderDmToggle = (item: { key: ToggleKey; label: string }) => (
    <label
      key={item.key}
      className={`flex items-center gap-2 ${canDm ? "cursor-pointer" : "cursor-not-allowed opacity-50"}`}
    >
      <input
        type="checkbox"
        disabled={!canDm}
        checked={settings[item.key]}
        onChange={(e) => setSettings((s) => ({ ...s, [item.key]: e.target.checked }))}
        className="size-4"
      />
      <span className="text-sm">{t(item.label)}</span>
    </label>
  );

  return (
    <div className="space-y-8">
      <form onSubmit={onSubmit} className="space-y-8">
        <fieldset className="space-y-3">
          <legend className="heading-rule text-osrs-gold mb-3 w-full pb-1 text-lg font-semibold">
            {t("Privacy")}
          </legend>
          {PRIVACY_TOGGLES.map(renderToggle)}
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="heading-rule text-osrs-gold mb-3 w-full pb-1 text-lg font-semibold">
            {t("Discord notifications")}
          </legend>
          {NOTIFICATION_TOGGLES.map(renderToggle)}
          {zone && (
            <p className="text-osrs-parchment-dark/60 pl-7 text-xs">
              {t("Recaps arrive around midday, {zone} — detected from this browser.", { zone })}
            </p>
          )}
          <RecapAccountPicker
            players={players}
            value={settings.recap_accounts}
            userHidden={settings.hidden}
            onChange={(recap_accounts) => setSettings((s) => ({ ...s, recap_accounts }))}
          />
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="heading-rule text-osrs-gold mb-3 w-full pb-1 text-lg font-semibold">
            {t("Submission DMs")}{" "}
            <span className="text-osrs-gold-bright align-middle text-xs font-normal">
              {t("(supporter perk)")}
            </span>
          </legend>
          {settings.dm_delivery_issue && (
            <Alert variant="error">
              <span className="block font-medium">{t("We couldn't DM you last time.")}</span>
              <span className="mt-1 block text-xs">
                {rich(
                  t,
                  "Your Discord privacy settings are blocking messages from the bot. In Discord, open the DropTracker server → click the server name → <strong>Privacy Settings</strong> → enable <strong>Direct Messages</strong> (you must also share a server with the bot). This notice clears automatically once a DM goes through.",
                  { strong: (c) => <strong>{c}</strong> },
                )}
              </span>
              <button
                type="button"
                onClick={() => {
                  setSettings((s) => ({ ...s, dm_delivery_issue: false }));
                  startTransition(async () => {
                    try {
                      await saveSettings({ dm_delivery_issue: false });
                    } catch {
                      /* dismiss is best-effort */
                    }
                  });
                }}
                className="border-osrs-bronze/40 hover:border-osrs-gold mt-2 rounded border px-2 py-1 text-xs"
              >
                {t("Dismiss")}
              </button>
            </Alert>
          )}
          {canDm ? (
            <p className="text-osrs-parchment-dark/60 text-xs">
              {t(
                "DM me on Discord when one of my own submissions is processed. Pick the types you care about — these are personal messages, independent of any group's channels.",
              )}
            </p>
          ) : (
            <p className="text-osrs-parchment-dark/60 text-xs">
              {t("Get a personal Discord DM for your own drops, personal bests and other achievements.")}{" "}
              <a href="/premium" className="text-osrs-gold-bright hover:underline">
                {t("Become a supporter →")}
              </a>
            </p>
          )}
          <div className="grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-3">
            {SUBMISSION_DM_TOGGLES.map(renderDmToggle)}
          </div>
          <label
            className={`flex flex-wrap items-center gap-2 ${canDm ? "" : "cursor-not-allowed opacity-50"}`}
          >
            <span className="text-sm font-medium">{t("Minimum drop value")}</span>
            <GpInput
              min={0}
              disabled={!canDm}
              value={settings.dm_min_value}
              emptyAs={0}
              placeholder="0"
              hint={t("Every drop is DMed")}
              onChange={(dm_min_value) => setSettings((s) => ({ ...s, dm_min_value }))}
              className="border-osrs-bronze/40 bg-osrs-surface-1 w-36 rounded border px-2 py-1 text-sm"
            />
            <span className="text-osrs-parchment-dark/60 text-xs">
              {t("drops below this value are not DMed (0 = everything).")}
            </span>
          </label>
        </fieldset>

        <div className="flex items-center gap-3">
          <Button type="submit" variant="secondary" disabled={!dirty || pending}>
            {pending ? t("Saving…") : t("Save changes")}
          </Button>
          {saved && <span className="text-osrs-green text-sm">{t("Saved.")}</span>}
        </div>
        {error && <Alert variant="error">{error}</Alert>}
      </form>

      <AccountVisibility
        players={players}
        userHidden={settings.hidden}
        onUpdated={(next) => setSettings((s) => ({ ...s, players: next.players }))}
      />

      {settings.main_account_available && (
        <MainAccount
          players={players}
          userHidden={settings.hidden}
          mainPlayerId={settings.main_player_id ?? null}
          onUpdated={(next) =>
            setSettings((s) => ({ ...s, main_player_id: next.main_player_id ?? null, players: next.players }))
          }
        />
      )}
    </div>
  );
}

/**
 * Which account(s) the monthly recap covers. Only shown to people who have more
 * than one linked: with a single account the choice is between one card and the
 * same card, and an extra control to read past is a cost paid by everyone to
 * serve nobody. The "Choose accounts" button on the recap DM offers the same
 * choice, and both write the same value (lib/recap-accounts.ts).
 */
function RecapAccountPicker({
  players,
  value,
  userHidden,
  onChange,
}: {
  players: AccountSettings["players"];
  value: string;
  userHidden: boolean;
  onChange: (value: string) => void;
}) {
  const t = useT();
  const parsed = parseRecapAccounts(value);
  // The mode is state of its own rather than derived from the value: "only
  // the accounts I pick" with nothing ticked yet stores as "" (the default),
  // and a select that followed the stored value would snap back to "biggest
  // month" the moment someone chose it.
  const [mode, setMode] = useState<RecapAccountsMode>(parsed.mode);

  if (players.length < 2) return null;

  const ids = parsed.mode === "some" ? parsed.ids : [];
  // A pick can outlive the account it named (unlinked since). Shown as a ticked
  // row of its own rather than dropped: silently losing it would look like the
  // setting was never saved, and the fix is to untick it.
  const stale = ids.filter((id) => !players.some((p) => p.id === id));
  // Hidden accounts are excluded from recaps upstream, so naming one is a
  // silent "send me nothing" — worth saying out loud at the point of choosing.
  const chosenHidden = userHidden || players.some((p) => ids.includes(p.id) && p.hidden);

  const pickMode = (next: RecapAccountsMode) => {
    setMode(next);
    onChange(formatRecapAccounts(next, next === "some" ? ids : []));
  };
  const toggle = (id: number, on: boolean) => {
    onChange(formatRecapAccounts("some", on ? [...ids, id] : ids.filter((x) => x !== id)));
  };

  return (
    <div className="space-y-2 pl-7">
      <label className="block text-sm font-medium" htmlFor="recap-accounts">
        {t("Which accounts to recap")}
      </label>
      <select
        id="recap-accounts"
        value={mode}
        onChange={(e) => pickMode(e.target.value as RecapAccountsMode)}
        className="border-osrs-bronze/40 bg-osrs-surface-1 w-full max-w-xs rounded border px-2 py-1 text-sm"
      >
        <option value="best">{t("Whichever had the biggest month (default)")}</option>
        <option value="all">{t("Every account — one card each")}</option>
        <option value="some">{t("Only the accounts I pick")}</option>
      </select>
      {mode === "some" && (
        <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
          {players.map((p) => (
            <label key={p.id} className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                className="size-4"
                checked={ids.includes(p.id)}
                onChange={(e) => toggle(p.id, e.target.checked)}
              />
              <span className="text-sm">
                {p.name}
                {p.hidden ? ` ${t("(hidden)")}` : ""}
              </span>
            </label>
          ))}
          {stale.map((id) => (
            <label key={id} className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                className="size-4"
                checked
                onChange={() => toggle(id, false)}
              />
              <span className="text-osrs-red text-sm">{t("Account #{id} (no longer linked)", { id })}</span>
            </label>
          ))}
        </div>
      )}
      <p className="text-osrs-parchment-dark/60 text-xs">
        {rich(
          t,
          "Picking accounts sends a card for each of them — an account that tracked nothing that month gets none. Every account sends one card per account you played. Both apply once “DM me my monthly recap” is on above; the first, free recap is always a single card. You can also change this with the <strong>Choose accounts</strong> button on any recap DM.",
          { strong: (c) => <strong>{c}</strong> },
        )}
      </p>
      {mode === "some" && ids.length === 0 && (
        <p className="text-osrs-red text-xs">
          {t(
            "Tick at least one account — with none ticked, recaps fall back to whichever had the biggest month.",
          )}
        </p>
      )}
      {chosenHidden && (
        <p className="text-osrs-red text-xs">
          {userHidden
            ? t("“Hide me everywhere” is on, so no recaps are sent for any account.")
            : t("A hidden account is ticked, so no recap will be sent for it.")}
        </p>
      )}
      {stale.length > 0 && (
        <p className="text-osrs-red text-xs">
          {t("An account you picked isn't linked to you any more — untick it, or no recap goes out for it.")}
        </p>
      )}
    </div>
  );
}

/** Per-account visibility — applies immediately, independent of the form above. */
function AccountVisibility({
  players,
  userHidden,
  onUpdated,
}: {
  players: AccountSettings["players"];
  userHidden: boolean;
  onUpdated: (settings: AccountSettings) => void;
}) {
  const t = useT();
  const [pendingId, setPendingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (players.length === 0) return null;

  const toggle = async (id: number, hidden: boolean) => {
    setError(null);
    setPendingId(id);
    try {
      onUpdated(await setPlayerHidden(id, hidden));
    } catch (err) {
      setError(getErrorMessage(err, t("Couldn't update that account. Please try again.")));
    } finally {
      setPendingId(null);
    }
  };

  return (
    <section className="space-y-3">
      <h2 className="heading-rule text-osrs-gold mb-3 pb-1 text-lg font-semibold">
        {t("Account visibility")}
      </h2>
      <p className="text-osrs-parchment-dark/60 text-xs">
        {t("Hide individual accounts from public leaderboards, search, and profiles. Changes apply immediately.")}
        {userHidden && ` ${t("While “Hide me everywhere” is on, every account is already hidden.")}`}
      </p>
      <ul className="space-y-2">
        {players.map((p) => (
          <li
            key={p.id}
            className="border-osrs-bronze/30 flex items-center justify-between rounded border px-3 py-2"
          >
            <span className="text-sm font-medium">{p.name}</span>
            <button
              type="button"
              disabled={pendingId !== null}
              onClick={() => toggle(p.id, !p.hidden)}
              className="border-osrs-bronze/40 hover:border-osrs-gold rounded border px-3 py-1 text-xs disabled:cursor-not-allowed disabled:opacity-50"
              aria-pressed={p.hidden}
            >
              {pendingId === p.id ? t("Saving…") : p.hidden ? t("Hidden") : t("Visible")}
            </button>
          </li>
        ))}
      </ul>
      {error && <Alert variant="error">{error}</Alert>}
    </section>
  );
}

/**
 * Main account: the one used for the member's Discord nickname and voice time
 * points in their clans (dev-tracker #47). Automatic = the account they last
 * played on in that clan. Hidden accounts can't be picked. Shown only while
 * the feature is rolled out to the member or one of their clans.
 */
function MainAccount({
  players,
  userHidden,
  mainPlayerId,
  onUpdated,
}: {
  players: AccountSettings["players"];
  userHidden: boolean;
  mainPlayerId: number | null;
  onUpdated: (settings: AccountSettings) => void;
}) {
  const t = useT();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  if (players.length === 0) return null;
  const visible = players.filter((p) => !p.hidden);

  const onChange = (raw: string) => {
    setError(null);
    const id = raw === "" ? null : Number(raw);
    startTransition(async () => {
      try {
        onUpdated(await setMainAccount(id));
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't save your main account. Please try again.")));
      }
    });
  };

  return (
    <section className="space-y-3">
      <h2 className="heading-rule text-osrs-gold mb-3 pb-1 text-lg font-semibold">{t("Main account")}</h2>
      <p className="text-osrs-parchment-dark/60 text-xs">
        {t("Used for your Discord nickname and voice time points.")}{" "}
        {t("Automatic uses the account you last played on in each clan. Hidden accounts are never used.")}
      </p>
      {userHidden ? (
        <p className="text-osrs-parchment-dark/60 text-xs">
          {t("While “Hide me everywhere” is on, none of your accounts are used.")}
        </p>
      ) : (
        <select
          aria-label={t("Main account")}
          className="border-osrs-bronze/40 bg-osrs-surface-2 focus:border-osrs-gold rounded-lg border px-3 py-2 text-sm outline-none disabled:opacity-50"
          value={mainPlayerId != null && visible.some((p) => p.id === mainPlayerId) ? String(mainPlayerId) : ""}
          disabled={pending}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">{t("Automatic")}</option>
          {visible.map((p) => (
            <option key={p.id} value={String(p.id)}>
              {p.name}
            </option>
          ))}
        </select>
      )}
      {error && <Alert variant="error">{error}</Alert>}
    </section>
  );
}
