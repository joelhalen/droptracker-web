"use client";

/**
 * Group custom-points management (XF addon parity, rebuilt):
 * base award rules per submission type, behavior settings (sharing/splits/
 * caps/visibility), per-item/NPC overrides, include-exclude lists, timed
 * boosts, leaderboard seasons, manual adjustments with audit trail, award
 * history, and a danger-zone full reset.
 *
 * All mutations go through server actions in
 * `app/(admin)/groups/[id]/points/actions.ts`; the backend enforces the
 * `custom_points` entitlement on every write.
 */

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import type { Route } from "next";
import type {
  EventItemSourceNpc,
  PointBoost,
  PointListEntry,
  PointListType,
  PointMod,
  PointsBehavior,
  PointSeason,
  PointsHistoryPage,
  PointsSettings,
  PointRule,
} from "@droptracker/api-types";
import { getErrorMessage } from "@/lib/errors";
import { msg, rich } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/groups";
import { groupEntries, listEntryPayload } from "@/lib/point-lists";
import { Alert, Card, EmptyState } from "@/components/ui";
import { NameSearch } from "@/components/event-task-form";
import { QuantityInput } from "@/components/quantity-input";
import { PET_BEHAVIOR_KEYS, PetsSection } from "@/components/points-pets-section";
import {
  addPointBoost,
  addPointListEntry,
  addPointMod,
  addPointSeason,
  adjustPoints,
  editPointBoost,
  editPointMod,
  fetchPointItemSources,
  loadPointsHistory,
  removePointBoost,
  removePointListEntry,
  removePointMod,
  removePointSeason,
  resetGroupPoints,
  savePointsSettings,
  searchPointItems,
  searchPointNpcs,
  searchPointPlayers,
} from "@/app/(site)/(admin)/groups/[id]/points/manage/actions";

const field =
  "bg-osrs-brown-dark/60 border-osrs-bronze/30 text-osrs-parchment placeholder:text-osrs-parchment-dark/40 rounded border px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-osrs-gold/60";

const REASON_LABELS: Record<string, string> = {
  drop: msg("Drops"),
  pb: msg("Personal bests"),
  pet: msg("New pets"),
  clog: msg("Collection log slots"),
  easy_ca: msg("Easy combat achievements"),
  medium_ca: msg("Medium combat achievements"),
  hard_ca: msg("Hard combat achievements"),
  elite_ca: msg("Elite combat achievements"),
  master_ca: msg("Master combat achievements"),
  grandmaster_ca: msg("Grandmaster combat achievements"),
};

const EVENT_TYPE_OPTIONS = [
  { value: "any", label: msg("Any submission type") },
  { value: "drop", label: msg("Drops") },
  { value: "pb", label: msg("Personal bests") },
  { value: "pet", label: msg("Pets") },
  { value: "clog", label: msg("Collection log") },
];

const LIST_TYPE_HELP: Record<PointListType, string> = {
  blacklist: msg("Matching submissions never award points."),
  whitelist: msg("When any whitelist entries exist, ONLY matching submissions award points."),
  no_split: msg("Matching submissions award only the receiver — never split to teammates."),
};

const LIST_TYPE_LABELS: Record<PointListType, string> = {
  blacklist: msg("Blacklist"),
  whitelist: msg("Whitelist"),
  no_split: msg("No split"),
};

function SectionHeading({ title, hint }: { title: string; hint?: string }) {
  return (
    <div>
      <h2 className="text-osrs-gold text-lg font-semibold">{title}</h2>
      {hint && <p className="text-osrs-parchment-dark/70 mt-0.5 text-sm">{hint}</p>}
    </div>
  );
}

/** How many rows the paginated overrides table / list columns show per page. */
const PAGE_SIZE = 10;
const LIST_PAGE_SIZE = 6;

/** Does an item/NPC target (override or list entry) match a lowercased query? */
function targetMatches(
  q: string,
  t: {
    item_name?: string | null;
    npc_name?: string | null;
    item_id?: number | null;
    npc_id?: number | null;
    description?: string | null;
  },
): boolean {
  return [
    t.item_name,
    t.npc_name,
    t.description,
    t.item_id ? `#${t.item_id}` : null,
    t.npc_id ? `#${t.npc_id}` : null,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
    .includes(q);
}

/** Compact search box (magnifier + clear) that filters a section in real time. */
function SearchInput({
  value,
  onChange,
  placeholder,
  className = "",
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  className?: string;
}) {
  const t = useT();
  return (
    <div className={`relative ${className}`}>
      <svg
        viewBox="0 0 24 24"
        className="text-osrs-parchment-dark/40 pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <circle cx="11" cy="11" r="7" />
        <path d="m21 21-4.35-4.35" />
      </svg>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="bg-osrs-brown-dark/60 border-osrs-bronze/30 text-osrs-parchment placeholder:text-osrs-parchment-dark/40 focus:ring-osrs-gold/60 w-full rounded border py-2 pl-8 pr-8 text-sm focus:outline-none focus:ring-1"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label={t("Clear search")}
          className="text-osrs-parchment-dark/50 hover:text-osrs-gold absolute right-2 top-1/2 -translate-y-1/2"
        >
          ✕
        </button>
      )}
    </div>
  );
}

/** Prev/next pager (award-history style) with a result-count summary. */
function Pager({
  page,
  totalPages,
  onPage,
  summary,
}: {
  page: number;
  totalPages: number;
  onPage: (p: number) => void;
  summary: string;
}) {
  const t = useT();
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-osrs-parchment-dark/50 text-xs">{summary}</span>
      {totalPages > 1 && (
        <div className="flex items-center gap-3 text-sm">
          <button
            type="button"
            onClick={() => onPage(page - 1)}
            disabled={page <= 1}
            className="text-osrs-gold-bright disabled:text-osrs-parchment-dark/30 hover:underline"
          >
            {t("← Prev")}
          </button>
          <span className="text-osrs-parchment-dark/60">
            {t("Page {page} of {total}", { page, total: totalPages })}
          </span>
          <button
            type="button"
            onClick={() => onPage(page + 1)}
            disabled={page >= totalPages}
            className="text-osrs-gold-bright disabled:text-osrs-parchment-dark/30 hover:underline"
          >
            {t("Next →")}
          </button>
        </div>
      )}
    </div>
  );
}

function TargetChip({
  itemName,
  npcName,
  itemId,
  npcId,
}: {
  itemName?: string | null;
  npcName?: string | null;
  itemId?: number | null;
  npcId?: number | null;
}) {
  const t = useT();
  const item = itemName || itemId ? (itemName ?? `Item #${itemId}`) : null;
  const npc = npcName || npcId ? (npcName ?? `NPC #${npcId}`) : null;
  return (
    <span>
      {item && npc
        ? t("{item} from {npc}", { item, npc })
        : item
          ? item
          : npc
            ? t("from {npc}", { npc })
            : t("Anything")}
    </span>
  );
}

/* -------------------------------------------------------------------------- */

export function PointsManager({
  groupId,
  initialSettings,
  initialMods,
  initialLists,
  initialBoosts,
  initialHistory,
}: {
  groupId: number;
  initialSettings: PointsSettings;
  initialMods: PointMod[];
  initialLists: PointListEntry[];
  initialBoosts: PointBoost[];
  initialHistory: PointsHistoryPage;
}) {
  const t = useT();
  const enabled = initialSettings.enabled;

  return (
    <div className="space-y-8">
      {!enabled && (
        <Alert variant="info">
          {t(
            "The custom points system requires a subscription tier that includes it. Your current configuration is shown below, but points are not being awarded and changes are locked.",
          )}{" "}
          <Link
            href={`/groups/${groupId}/subscription` as Route}
            className="text-osrs-gold-bright font-medium hover:underline"
          >
            {t("View subscription options →")}
          </Link>
        </Alert>
      )}

      <p className="text-osrs-parchment-dark/80 max-w-3xl text-sm">
        {t(
          "Award points to members automatically for drops, personal bests, pets, collection log slots and combat achievements — with per-item and per-boss overrides, timed boost events, and a points leaderboard.",
        )}{" "}
        <Link
          href={`/groups/${groupId}/points/leaderboard` as Route}
          className="text-osrs-gold-bright font-medium hover:underline"
        >
          {t("View the leaderboard →")}
        </Link>
      </p>

      <PointsSwitch
        groupId={groupId}
        initial={initialSettings.behavior.points_enabled}
        disabled={!enabled}
      />
      <RulesSection groupId={groupId} initial={initialSettings.rules} disabled={!enabled} />
      <PetsSection
        groupId={groupId}
        initial={initialSettings.behavior}
        newPetAward={initialSettings.rules.find((r) => r.reason === "pet")?.award ?? 0}
        disabled={!enabled}
      />
      <BehaviorSection groupId={groupId} initial={initialSettings.behavior} disabled={!enabled} />
      <ModsSection groupId={groupId} initial={initialMods} disabled={!enabled} />
      <ListsSection groupId={groupId} initial={initialLists} disabled={!enabled} />
      <BoostsSection groupId={groupId} initial={initialBoosts} disabled={!enabled} />
      <SeasonsSection groupId={groupId} initial={initialSettings.seasons} disabled={!enabled} />
      <AdjustSection groupId={groupId} disabled={!enabled} />
      <HistorySection groupId={groupId} initial={initialHistory} />
      <DangerSection groupId={groupId} />
    </div>
  );
}

/* --- On/off switch --------------------------------------------------------- */

/** The clan's switch for its whole points system. Every plan includes points,
 * so nothing is awarded, shown on profiles or offered as a board until the
 * clan turns this on. Saves on its own, straight away. */
function PointsSwitch({
  groupId,
  initial,
  disabled,
}: {
  groupId: number;
  initial: boolean;
  disabled: boolean;
}) {
  const t = useT();
  const [on, setOn] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const flip = (next: boolean) =>
    startTransition(async () => {
      setError(null);
      try {
        const result = await savePointsSettings(groupId, { behavior: { points_enabled: next } });
        setOn(result.behavior.points_enabled);
      } catch (err) {
        setError(getErrorMessage(err));
      }
    });

  return (
    <Card padding="p-4" className="space-y-2 text-sm">
      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          checked={on}
          disabled={disabled || pending}
          onChange={(e) => flip(e.target.checked)}
          className="mt-1"
        />
        <span>
          <span className="text-osrs-parchment font-semibold">
            {on ? t("Points system on") : t("Points system off")}
          </span>
          <span className="text-osrs-parchment-dark/60 block text-xs">
            {on
              ? t("Members earn points by the rules below. Their points show on their profiles and on your points leaderboard.")
              : t("Nothing is awarded and no points are shown for this clan. Your rules are kept, so you can set them up first and turn points on when you are ready.")}
          </span>
        </span>
      </label>
      {error && <Alert variant="error">{error}</Alert>}
    </Card>
  );
}

/* --- Base rules ------------------------------------------------------------ */

function RulesSection({
  groupId,
  initial,
  disabled,
}: {
  groupId: number;
  initial: PointRule[];
  disabled: boolean;
}) {
  const t = useT();
  const [rules, setRules] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();

  const setRule = (reason: string, patch: Partial<PointRule>) =>
    setRules((prev) => prev.map((r) => (r.reason === reason ? { ...r, ...patch } : r)));

  const save = () =>
    startTransition(async () => {
      setError(null);
      setSaved(false);
      try {
        const result = await savePointsSettings(groupId, {
          rules: rules.map((r) => ({ reason: r.reason, award: r.award, divisor: r.divisor })),
        });
        setRules(result.rules);
        setSaved(true);
      } catch (err) {
        setError(getErrorMessage(err));
      }
    });

  return (
    <section className="space-y-3">
      <SectionHeading
        title={t("Award rules")}
        hint={t(
          "Base points per submission type. Drops award (GP value ÷ divisor) × award, rounded; the divisor is also a minimum, so a drop worth less than it awards nothing. Everything else is a flat award. Set an award to 0 to disable that type.",
        )}
      />
      <Card padding="p-0" className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-osrs-bronze/25 text-osrs-parchment-dark/60 border-b text-left text-xs uppercase">
              <th className="px-4 py-2.5">{t("Submission type")}</th>
              <th className="px-4 py-2.5">{t("Points awarded")}</th>
              <th className="px-4 py-2.5">{t("GP divisor")}</th>
            </tr>
          </thead>
          <tbody>
            {rules.map((r) => (
              <tr key={r.reason} className="border-osrs-bronze/15 border-b last:border-0">
                <td className="px-4 py-2">
                  <div className="font-medium">{REASON_LABELS[r.reason] ? t(REASON_LABELS[r.reason]) : r.reason}</div>
                  {r.description && (
                    <div className="text-osrs-parchment-dark/50 text-xs">{r.description}</div>
                  )}
                </td>
                <td className="px-4 py-2">
                  <QuantityInput
                    min={0}
                    value={r.award}
                    disabled={disabled}
                    onChange={(award) => setRule(r.reason, { award })}
                    className={`${field} w-28`}
                  />
                </td>
                <td className="px-4 py-2">
                  {r.uses_divisor ? (
                    <QuantityInput
                      min={1}
                      value={r.divisor}
                      disabled={disabled}
                      onChange={(divisor) => setRule(r.reason, { divisor })}
                      className={`${field} w-36`}
                    />
                  ) : (
                    <span className="text-osrs-parchment-dark/40">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      {error && <Alert variant="error">{error}</Alert>}
      {saved && <Alert variant="success">{t("Award rules saved.")}</Alert>}
      <button
        type="button"
        onClick={save}
        disabled={disabled || pending}
        className="bg-osrs-gold/90 text-osrs-brown-dark rounded px-4 py-2 text-sm font-semibold hover:bg-osrs-gold disabled:opacity-50"
      >
        {pending ? t("Saving…") : t("Save award rules")}
      </button>
    </section>
  );
}

/* --- Behavior --------------------------------------------------------------- */

function BehaviorSection({
  groupId,
  initial,
  disabled,
}: {
  groupId: number;
  initial: PointsBehavior;
  disabled: boolean;
}) {
  const t = useT();
  const [behavior, setBehavior] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();

  const set = <K extends keyof PointsBehavior>(key: K, value: PointsBehavior[K]) =>
    setBehavior((prev) => ({ ...prev, [key]: value }));

  const save = () =>
    startTransition(async () => {
      setError(null);
      setSaved(false);
      try {
        // The Pets section owns the pet keys; sending this form's copy of
        // them would overwrite what was saved there since the page loaded.
        const general: Partial<PointsBehavior> = { ...behavior };
        for (const key of PET_BEHAVIOR_KEYS) delete general[key];
        // The on/off switch saves itself (PointsSwitch); same reason.
        delete general.points_enabled;
        const result = await savePointsSettings(groupId, { behavior: general });
        setBehavior(result.behavior);
        setSaved(true);
      } catch (err) {
        setError(getErrorMessage(err));
      }
    });

  const toggle = (key: keyof PointsBehavior, label: string, help: string) => (
    <label className="flex items-start gap-3">
      <input
        type="checkbox"
        checked={Boolean(behavior[key])}
        disabled={disabled}
        onChange={(e) => set(key, e.target.checked as never)}
        className="mt-1"
      />
      <span>
        <span className="text-osrs-parchment font-medium">{label}</span>
        <span className="text-osrs-parchment-dark/60 block text-xs">{help}</span>
      </span>
    </label>
  );

  return (
    <section className="space-y-3">
      <SectionHeading title={t("Behavior")} hint={t("How points are calculated, shared and displayed.")} />
      <Card padding="p-4" className="space-y-4 text-sm">
        {toggle(
          "stacks_award_points",
          t("Stacked drops pool their value"),
          t("On: a stack's full GP value is used for the divisor formula. Off: each item in the stack is valued separately (no remainder pooling)."),
        )}
        {toggle(
          "point_sharing",
          t("Share points with teammates"),
          t("Award points to other group members listed on a submission (e.g. raid teammates)."),
        )}
        {behavior.point_sharing && (
          <label className="ml-7 flex items-center gap-3">
            <span className="text-osrs-parchment-dark/80">{t("Sharing method")}</span>
            <select
              value={behavior.point_sharing_method}
              disabled={disabled}
              onChange={(e) => set("point_sharing_method", e.target.value as never)}
              className={field}
            >
              <option value="equal_split">{t("Split equally between participants")}</option>
              <option value="award_all">{t("Everyone gets the full award")}</option>
            </select>
          </label>
        )}
        {toggle(
          "points_require_group_only",
          t("Group-only content"),
          t("Only award points for solo content, or group content that includes at least one other member of this group."),
        )}
        {behavior.points_require_group_only && (
          <div className="ml-7">
            {toggle(
              "points_group_content_only",
              t("No solo content"),
              t(
                "Drops only earn points when they come from group content done with at least one other member of this group. Solo kills, skilling and other solo drops earn nothing. PBs, collection log slots, combat achievements and pets are not affected.",
              ),
            )}
          </div>
        )}
        {toggle(
          "points_from_clan_chat",
          t("Award points from clan chat tracking"),
          t(
            "Drops, pets, new collection log slots and PBs recorded from clan chat broadcasts (for members who don't run the plugin) earn points like plugin submissions. The points go to that player alone: a broadcast doesn't say who else was there, so nothing is shared, and with \"No solo content\" on, chat drops earn nothing.",
          ),
        )}
        {toggle(
          "points_leaderboard_public",
          t("Public leaderboard"),
          t("Anyone can view your points leaderboard. Off: only group members and admins can see it."),
        )}
        {toggle(
          "points_combine_accounts",
          t("Combine each member's accounts"),
          t(
            "Count every RuneScape account a member has claimed on Discord — and that is currently in this group — as one leaderboard entry with one total. Off: each account is ranked on its own. This changes how points are shown, not how they are earned, so you can switch it back at any time.",
          ),
        )}
        <p className="text-osrs-parchment-dark/50 text-xs">
          {t(
            "Only current members appear on the leaderboard and in the Discord commands. When an account leaves the group its points stop counting — nothing is deleted, so they return if it rejoins. The award history below still lists everyone.",
          )}
        </p>
        {toggle(
          "points_ephemeral_messages",
          t("Ephemeral messages"),
          t(
            "On: replies to /add-group-points, /remove-group-points and the Modify Entry menu are only shown to the admin who used them. Off: changes are posted in the channel, so everyone can see what changed and who changed it.",
          ),
        )}
        <div className="flex flex-wrap gap-6">
          <label className="flex items-center gap-3">
            <span className="text-osrs-parchment-dark/80">{t("Minimum points per submission")}</span>
            <QuantityInput
              min={0}
              value={behavior.min_submission_pts}
              emptyAs={0}
              placeholder="0"
              disabled={disabled}
              onChange={(v) => set("min_submission_pts", v)}
              className={`${field} w-28`}
            />
          </label>
          <label className="flex items-center gap-3">
            <span className="text-osrs-parchment-dark/80">{t("Maximum points per submission")}</span>
            <QuantityInput
              min={0}
              value={behavior.max_submission_pts}
              emptyAs={0}
              placeholder="0"
              disabled={disabled}
              onChange={(v) => set("max_submission_pts", v)}
              className={`${field} w-28`}
            />
          </label>
        </div>
        <p className="text-osrs-parchment-dark/50 text-xs">
          {t("Bounds apply per player per submission; 0 disables a bound.")}
        </p>
      </Card>
      {error && <Alert variant="error">{error}</Alert>}
      {saved && <Alert variant="success">{t("Behavior settings saved.")}</Alert>}
      <button
        type="button"
        onClick={save}
        disabled={disabled || pending}
        className="bg-osrs-gold/90 text-osrs-brown-dark rounded px-4 py-2 text-sm font-semibold hover:bg-osrs-gold disabled:opacity-50"
      >
        {pending ? t("Saving…") : t("Save behavior")}
      </button>
    </section>
  );
}

/* --- Item/NPC overrides ------------------------------------------------------ */

type PickedTarget = { item?: { id: number; name: string }; npc?: { id: number; name: string } };

function TargetPicker({
  groupId,
  target,
  setTarget,
  disabled,
  exclusive = false,
}: {
  groupId: number;
  target: PickedTarget;
  setTarget: (t: PickedTarget) => void;
  disabled?: boolean;
  /** Item and NPC are alternatives rather than an AND — picking one clears
   * the other, and only the chosen half is shown. The include/exclude lists
   * use this: "this item from that boss" is expressed by the source picker
   * below (which offers the sources the item is actually recorded from),
   * so an unguided NPC box beside the item could only produce a pairing that
   * never matches. */
  exclusive?: boolean;
}) {
  const t = useT();
  const showItem = !exclusive || !target.npc;
  const showNpc = !exclusive || !target.item;
  return (
    <div className={`grid gap-2 ${showItem && showNpc ? "sm:grid-cols-2" : ""}`}>
      {showItem && (
        <div>
          {target.item ? (
            <button
              type="button"
              onClick={() => setTarget({ ...target, item: undefined })}
              className="border-osrs-bronze/40 text-osrs-parchment hover:border-osrs-gold/60 w-full rounded border px-3 py-2 text-left text-sm"
            >
              {target.item.name} <span className="text-osrs-parchment-dark/50">✕</span>
            </button>
          ) : (
            <NameSearch
              placeholder={exclusive ? t("Item…") : t("Item (optional)…")}
              iconBase="itemdb"
              disabled={disabled}
              search={(q) => searchPointItems(groupId, q)}
              onPick={(e) =>
                setTarget({
                  ...target,
                  item: { id: e.id, name: e.name },
                  ...(exclusive ? { npc: undefined } : {}),
                })
              }
            />
          )}
        </div>
      )}
      {showNpc && (
        <div>
          {target.npc ? (
            <button
              type="button"
              onClick={() => setTarget({ ...target, npc: undefined })}
              className="border-osrs-bronze/40 text-osrs-parchment hover:border-osrs-gold/60 w-full rounded border px-3 py-2 text-left text-sm"
            >
              {target.npc.name} <span className="text-osrs-parchment-dark/50">✕</span>
            </button>
          ) : (
            <NameSearch
              placeholder={exclusive ? t("…or an NPC / boss") : t("NPC / boss (optional)…")}
              iconBase="npcdb"
              disabled={disabled}
              search={(q) => searchPointNpcs(groupId, q)}
              onPick={(e) =>
                setTarget({
                  ...target,
                  npc: { id: e.id, name: e.name },
                  ...(exclusive ? { item: undefined } : {}),
                })
              }
            />
          )}
        </div>
      )}
    </div>
  );
}

function ModsSection({
  groupId,
  initial,
  disabled,
}: {
  groupId: number;
  initial: PointMod[];
  disabled: boolean;
}) {
  const t = useT();
  const [mods, setMods] = useState(initial);
  const [target, setTarget] = useState<PickedTarget>({});
  const [eventType, setEventType] = useState("any");
  const [award, setAward] = useState(1);
  const [divisor, setDivisor] = useState(1);
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pending, startTransition] = useTransition();

  const add = () =>
    startTransition(async () => {
      setError(null);
      try {
        const next = await addPointMod(groupId, {
          item_id: target.item?.id ?? null,
          npc_id: target.npc?.id ?? null,
          event_type: eventType,
          award,
          divisor,
          description: description || null,
        });
        setMods(next);
        setTarget({});
        setDescription("");
      } catch (err) {
        setError(getErrorMessage(err));
      }
    });

  const remove = (modId: number) =>
    startTransition(async () => {
      setError(null);
      try {
        setMods(await removePointMod(groupId, modId));
      } catch (err) {
        setError(getErrorMessage(err));
      }
    });

  const saveAward = (mod: PointMod, patch: { award?: number; divisor?: number }) =>
    startTransition(async () => {
      setError(null);
      try {
        setMods(await editPointMod(groupId, mod.id, patch));
      } catch (err) {
        setError(getErrorMessage(err));
      }
    });

  const q = query.trim().toLowerCase();
  const filtered = q ? mods.filter((m) => targetMatches(q, m)) : mods;
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, totalPages);
  const pageRows = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <SectionHeading
          title={t("Item & boss overrides")}
          hint={t(
            "Replace the default award for specific items and/or NPCs. For drops with a quantity, an override awards points per item; otherwise it's the divisor formula (or a flat award for non-drop types).",
          )}
        />
        {mods.length > 0 && (
          <SearchInput
            value={query}
            onChange={(v) => {
              setQuery(v);
              setPage(1);
            }}
            placeholder={t("Search overrides…")}
            className="w-full sm:w-72"
          />
        )}
      </div>

      {mods.length === 0 ? (
        <EmptyState title={t("No overrides yet")} hint={t("All submissions use the base award rules.")} />
      ) : filtered.length === 0 ? (
        <Card padding="p-6">
          <p className="text-osrs-parchment-dark/50 text-center text-sm">
            {t("No overrides match “{query}”.", { query })}
          </p>
        </Card>
      ) : (
        <>
          <Card padding="p-0" className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-osrs-bronze/25 text-osrs-parchment-dark/60 border-b text-left text-xs uppercase">
                  <th className="px-4 py-2.5">{t("Target")}</th>
                  <th className="px-4 py-2.5">{t("Applies to")}</th>
                  <th className="px-4 py-2.5">{t("Award")}</th>
                  <th className="px-4 py-2.5">{t("Divisor")}</th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {pageRows.map((m) => (
                  <tr key={m.id} className="border-osrs-bronze/15 border-b last:border-0">
                    <td className="px-4 py-2">
                      <TargetChip
                        itemName={m.item_name}
                        itemId={m.item_id}
                        npcName={m.npc_name}
                        npcId={m.npc_id}
                      />
                      {m.description && (
                        <div className="text-osrs-parchment-dark/50 text-xs">{m.description}</div>
                      )}
                    </td>
                    <td className="px-4 py-2">
                      {(() => {
                        const label = EVENT_TYPE_OPTIONS.find((o) => o.value === m.event_type)?.label;
                        return label ? t(label) : m.event_type;
                      })()}
                    </td>
                    <td className="px-4 py-2">
                      <QuantityInput
                        min={0}
                        value={m.award}
                        disabled={disabled}
                        commitOn="blur"
                        onChange={(award) => saveAward(m, { award })}
                        className={`${field} w-24`}
                      />
                    </td>
                    <td className="px-4 py-2">
                      <QuantityInput
                        min={1}
                        value={m.divisor}
                        disabled={disabled}
                        commitOn="blur"
                        onChange={(divisor) => saveAward(m, { divisor })}
                        className={`${field} w-28`}
                      />
                    </td>
                    <td className="px-4 py-2 text-right">
                      {m.can_modify && (
                        <button
                          type="button"
                          onClick={() => remove(m.id)}
                          disabled={disabled || pending}
                          className="text-osrs-red/80 text-xs hover:underline disabled:opacity-50"
                        >
                          {t("Remove")}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          <Pager
            page={current}
            totalPages={totalPages}
            onPage={setPage}
            summary={
              q
                ? t.plural(mods.length, "{shown} of {count} override", "{shown} of {count} overrides", {
                    shown: filtered.length,
                  })
                : t.plural(mods.length, "{shown} override", "{shown} overrides", { shown: filtered.length })
            }
          />
        </>
      )}

      <Card padding="p-4" className="space-y-3">
        <div className="text-osrs-parchment text-sm font-medium">{t("Add an override")}</div>
        <TargetPicker groupId={groupId} target={target} setTarget={setTarget} disabled={disabled} />
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <select
            value={eventType}
            onChange={(e) => setEventType(e.target.value)}
            disabled={disabled}
            className={field}
          >
            {EVENT_TYPE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {t(o.label)}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-2">
            <span className="text-osrs-parchment-dark/70">{t("Award")}</span>
            <QuantityInput
              min={0}
              value={award}
              disabled={disabled}
              onChange={setAward}
              className={`${field} w-24`}
            />
          </label>
          <label className="flex items-center gap-2">
            <span className="text-osrs-parchment-dark/70">{t("Divisor")}</span>
            <QuantityInput
              min={1}
              value={divisor}
              disabled={disabled}
              onChange={setDivisor}
              className={`${field} w-28`}
            />
          </label>
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t("Note (optional)")}
            disabled={disabled}
            className={`${field} flex-1`}
          />
          <button
            type="button"
            onClick={add}
            disabled={disabled || pending || (!target.item && !target.npc)}
            className="bg-osrs-gold/90 text-osrs-brown-dark rounded px-4 py-2 font-semibold hover:bg-osrs-gold disabled:opacity-50"
          >
            {t("Add override")}
          </button>
        </div>
      </Card>
      {error && <Alert variant="error">{error}</Alert>}
    </section>
  );
}

/* --- Include / exclude lists --------------------------------------------------- */

const IMG_BASE = "https://www.droptracker.io/img";

/** Which drop sources a listed item applies to.
 *
 * The trap this exists to close: a list row matches only when BOTH its item and
 * its NPC match the submission, and loot from a reward container is recorded
 * against the container, not the boss that dropped it — so "Contract of shard
 * acquisition from Yama", typed into a free NPC box, never matched anything and
 * the item kept awarding points. Here the sources are the ones the item is
 * actually recorded from, they all start selected, and leaving them that way
 * stores no NPC at all (matching any source, including ones we have not seen
 * yet) rather than an enumeration of today's.
 */
function SourceRestriction({
  itemName,
  sources,
  state,
  excluded,
  setExcluded,
  disabled,
}: {
  itemName: string;
  sources: EventItemSourceNpc[] | null;
  state: "loading" | "error" | "ready";
  /** npc_id of each deselected chip; empty = all sources (unrestricted). */
  excluded: number[];
  setExcluded: (ids: number[]) => void;
  disabled: boolean;
}) {
  const t = useT();
  const note = "text-osrs-parchment-dark/60 text-xs";
  if (state === "loading")
    return <p className={note}>{t("Loading drop sources for {item}…", { item: itemName })}</p>;
  if (state === "error")
    return (
      <p className={note}>
        {t("Couldn't load drop sources — this entry will apply to {item} from any source.", { item: itemName })}
      </p>
    );
  if (!sources || sources.length === 0)
    return (
      <p className={note}>
        {t("No recorded drop sources for {item} — this entry applies to it from any source.", { item: itemName })}
      </p>
    );
  if (sources.length === 1)
    return (
      <p className={note}>
        {rich(
          t,
          "{item} is only recorded from <b>{source}</b>, so this entry applies to every one of its drops.",
          { b: (c) => <span className="text-osrs-parchment">{c}</span> },
          { item: itemName, source: sources[0]?.name ?? "" },
        )}
      </p>
    );

  const isOn = (src: EventItemSourceNpc) => !excluded.includes(src.npc_id);
  const on = sources.filter(isOn);
  const toggle = (src: EventItemSourceNpc) =>
    setExcluded(
      isOn(src) ? [...excluded, src.npc_id] : excluded.filter((id) => id !== src.npc_id),
    );

  return (
    <div className="border-osrs-bronze/20 bg-osrs-brown-dark/30 rounded border p-2">
      <div className="flex items-center gap-2 text-xs">
        <span className="text-osrs-parchment-dark/80">{t("Drop sources for {item}", { item: itemName })}</span>
        <span className="text-osrs-gold-bright ml-auto shrink-0 tabular-nums">
          {on.length}/{sources.length}
        </span>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {sources.map((src) => (
          <button
            type="button"
            key={src.npc_id}
            onClick={() => toggle(src)}
            aria-pressed={isOn(src)}
            disabled={disabled}
            title={src.tracked ? src.name : t("{name} · never seen in tracked drops", { name: src.name })}
            className={`flex items-center gap-1.5 rounded border px-2 py-1 text-xs ${
              isOn(src)
                ? "border-osrs-gold bg-osrs-gold/15 text-osrs-gold-bright"
                : "border-osrs-bronze/40 text-osrs-parchment-dark/60 hover:border-osrs-gold line-through"
            }`}
          >
            <img
              src={`${IMG_BASE}/npcdb/${src.npc_id}.png`}
              alt=""
              width={16}
              height={16}
              className="inline-block shrink-0 object-contain"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.visibility = "hidden";
              }}
            />
            <span>{src.name}</span>
            {!src.tracked && (
              <span className="text-amber-500" title={t("Never seen in tracked drops")}>
                ⚠
              </span>
            )}
          </button>
        ))}
      </div>
      <p
        className={`mt-1.5 text-[11px] ${
          on.length === 0 ? "text-amber-500" : "text-osrs-parchment-dark/50"
        }`}
      >
        {on.length === 0
          ? t("Keep at least one source selected.")
          : excluded.length === 0
            ? t(
                "All selected — this entry applies to every drop of the item, including from sources we haven't recorded yet.",
              )
            : t.plural(
                on.length,
                "This entry only applies to drops from the {count} selected source.",
                "This entry only applies to drops from the {count} selected sources.",
              )}
      </p>
    </div>
  );
}

/** One include/exclude column (blacklist/whitelist/no-split) with its own
 * search-aware pagination — a shared query from the parent narrows all three. */
function ListCard({
  type,
  entries,
  query,
  onRemove,
  disabled,
  pending,
}: {
  type: PointListType;
  entries: PointListEntry[];
  query: string;
  onRemove: (ids: number[]) => void;
  disabled: boolean;
  pending: boolean;
}) {
  const t = useT();
  const items = groupEntries(entries.filter((e) => e.list_type === type));
  const q = query.trim().toLowerCase();
  // Match on any row so a search never shows part of a multi-source entry.
  const filtered = q ? items.filter((g) => g.rows.some((e) => targetMatches(q, e))) : items;
  const [page, setPage] = useState(1);
  const totalPages = Math.max(1, Math.ceil(filtered.length / LIST_PAGE_SIZE));
  const current = Math.min(page, totalPages);
  const shown = filtered.slice((current - 1) * LIST_PAGE_SIZE, current * LIST_PAGE_SIZE);

  // A search narrows every column at once — jump each back to its first page.
  useEffect(() => {
    setPage(1);
  }, [q]);

  return (
    <Card padding="p-4">
      <div className="text-osrs-parchment text-sm font-semibold capitalize">
        {t(LIST_TYPE_LABELS[type])}
        <span className="text-osrs-parchment-dark/40 ml-1.5 text-xs font-normal tabular-nums">
          {items.length}
        </span>
      </div>
      <p className="text-osrs-parchment-dark/60 mb-2 mt-0.5 text-xs">{t(LIST_TYPE_HELP[type])}</p>
      {items.length === 0 ? (
        <p className="text-osrs-parchment-dark/40 text-sm">{t("Empty.")}</p>
      ) : filtered.length === 0 ? (
        <p className="text-osrs-parchment-dark/40 text-sm">{t("No matches.")}</p>
      ) : (
        <>
          <ul className="space-y-1 text-sm">
            {shown.map((g) => (
              <li key={g.key} className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <TargetChip
                    itemName={g.itemName}
                    itemId={g.itemId}
                    npcName={g.npcName}
                    npcId={g.npcId}
                  />
                  {g.sources.length > 0 && (
                    <div className="text-osrs-parchment-dark/60 text-xs">
                      {t("only from {sources}", {
                        sources: g.sources.map((s) => s.name ?? `NPC #${s.id}`).join(", "),
                      })}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onRemove(g.rows.map((e) => e.id))}
                  disabled={disabled || pending}
                  className="text-osrs-red/80 shrink-0 text-xs hover:underline disabled:opacity-50"
                >
                  {t("Remove")}
                </button>
              </li>
            ))}
          </ul>
          {totalPages > 1 && (
            <div className="border-osrs-bronze/15 text-osrs-parchment-dark/60 mt-2 flex items-center justify-between border-t pt-2 text-xs">
              <button
                type="button"
                onClick={() => setPage(current - 1)}
                disabled={current <= 1}
                className="text-osrs-gold-bright disabled:text-osrs-parchment-dark/30 hover:underline"
              >
                {t("← Prev")}
              </button>
              <span className="tabular-nums">
                {current}/{totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPage(current + 1)}
                disabled={current >= totalPages}
                className="text-osrs-gold-bright disabled:text-osrs-parchment-dark/30 hover:underline"
              >
                {t("Next →")}
              </button>
            </div>
          )}
        </>
      )}
    </Card>
  );
}

function ListsSection({
  groupId,
  initial,
  disabled,
}: {
  groupId: number;
  initial: PointListEntry[];
  disabled: boolean;
}) {
  const t = useT();
  const [entries, setEntries] = useState(initial);
  const [listType, setListType] = useState<PointListType>("blacklist");
  const [target, setTarget] = useState<PickedTarget>({});
  const [sources, setSources] = useState<EventItemSourceNpc[] | null>(null);
  const [sourceState, setSourceState] = useState<"loading" | "error" | "ready">("ready");
  const [excluded, setExcluded] = useState<number[]>([]);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const itemId = target.item?.id ?? null;
  useEffect(() => {
    setSources(null);
    setExcluded([]);
    if (itemId == null) {
      setSourceState("ready");
      return;
    }
    let cancelled = false;
    setSourceState("loading");
    fetchPointItemSources(groupId, itemId)
      .then((res) => {
        if (cancelled) return;
        setSources(res.npcs);
        setSourceState("ready");
      })
      .catch(() => {
        if (!cancelled) setSourceState("error");
      });
    return () => {
      cancelled = true;
    };
  }, [groupId, itemId]);

  const noSourceSelected =
    (sources?.length ?? 0) > 1 && sources!.every((s) => excluded.includes(s.npc_id));

  const add = () =>
    startTransition(async () => {
      setError(null);
      try {
        const next = await addPointListEntry(
          groupId,
          listEntryPayload({
            listType,
            item: target.item ?? null,
            npc: target.npc ?? null,
            sources,
            excluded,
          }),
        );
        setEntries(next);
        setTarget({});
      } catch (err) {
        setError(getErrorMessage(err));
      }
    });

  const remove = (entryIds: number[]) =>
    startTransition(async () => {
      setError(null);
      try {
        let next = entries;
        for (const id of entryIds) next = await removePointListEntry(groupId, id);
        setEntries(next);
      } catch (err) {
        setError(getErrorMessage(err));
      }
    });

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <SectionHeading
          title={t("Include / exclude lists")}
          hint={t(
            "Fine-grained gates evaluated before any award: blacklist blocks, whitelist restricts, no-split prevents teammate sharing.",
          )}
        />
        {entries.length > 0 && (
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder={t("Search entries…")}
            className="w-full sm:w-72"
          />
        )}
      </div>
      <div className="grid gap-3 lg:grid-cols-3">
        {(["blacklist", "whitelist", "no_split"] as const).map((listKind) => (
          <ListCard
            key={listKind}
            type={listKind}
            entries={entries}
            query={query}
            onRemove={remove}
            disabled={disabled}
            pending={pending}
          />
        ))}
      </div>
      <Card padding="p-4" className="space-y-3">
        <div className="text-osrs-parchment text-sm font-medium">{t("Add a list entry")}</div>
        <div className="flex flex-wrap items-start gap-3 text-sm">
          <select
            value={listType}
            onChange={(e) => setListType(e.target.value as PointListType)}
            disabled={disabled}
            className={field}
          >
            <option value="blacklist">{t(LIST_TYPE_LABELS.blacklist)}</option>
            <option value="whitelist">{t(LIST_TYPE_LABELS.whitelist)}</option>
            <option value="no_split">{t(LIST_TYPE_LABELS.no_split)}</option>
          </select>
          <div className="min-w-64 flex-1">
            <TargetPicker
              groupId={groupId}
              target={target}
              setTarget={setTarget}
              disabled={disabled}
              exclusive
            />
          </div>
          <button
            type="button"
            onClick={add}
            disabled={
              disabled ||
              pending ||
              (!target.item && !target.npc) ||
              sourceState === "loading" ||
              noSourceSelected
            }
            className="bg-osrs-gold/90 text-osrs-brown-dark rounded px-4 py-2 font-semibold hover:bg-osrs-gold disabled:opacity-50"
          >
            {t("Add entry")}
          </button>
        </div>
        {target.item && (
          <SourceRestriction
            itemName={target.item.name}
            sources={sources}
            state={sourceState}
            excluded={excluded}
            setExcluded={setExcluded}
            disabled={disabled || pending}
          />
        )}
      </Card>
      {error && <Alert variant="error">{error}</Alert>}
    </section>
  );
}

/* --- Timed boosts ---------------------------------------------------------------- */

type BoostOperation = "multiply" | "add" | "set" | "add_per_member";

/** Aware ISO instant → value for a datetime-local input (viewer's local wall time). */
function toLocalInputValue(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** The viewer's IANA timezone, resolved after mount (Intl is browser-dependent,
 * so rendering it during SSR would cause a hydration mismatch). */
function useLocalTz(): string {
  const [tz, setTz] = useState("");
  useEffect(() => {
    try {
      setTz(Intl.DateTimeFormat().resolvedOptions().timeZone);
    } catch {
      /* leave generic wording */
    }
  }, []);
  return tz;
}

/** Standard disclosure under datetime-local inputs: windows are entered and
 * shown in the viewer's local timezone but stored as exact instants. */
function LocalTzNote({ tz, what }: { tz: string; what: string }) {
  const t = useT();
  return (
    <div className="text-osrs-parchment-dark/60 text-xs">
      {what === "season"
        ? tz
          ? t(
              "Start and end times are in your local timezone ({tz}) — the season activates at that exact moment for everyone, and the windows listed above are shown in your local time too.",
              { tz },
            )
          : t(
              "Start and end times are in your local timezone — the season activates at that exact moment for everyone, and the windows listed above are shown in your local time too.",
            )
        : tz
          ? t(
              "Start and end times are in your local timezone ({tz}) — the boost activates at that exact moment for everyone, and the windows listed above are shown in your local time too.",
              { tz },
            )
          : t(
              "Start and end times are in your local timezone — the boost activates at that exact moment for everyone, and the windows listed above are shown in your local time too.",
            )}
    </div>
  );
}

function BoostsSection({
  groupId,
  initial,
  disabled,
}: {
  groupId: number;
  initial: PointBoost[];
  disabled: boolean;
}) {
  const t = useT();
  const [boosts, setBoosts] = useState(initial);
  const [startAt, setStartAt] = useState("");
  const [endAt, setEndAt] = useState("");
  const [eventType, setEventType] = useState("any");
  const [targetType, setTargetType] = useState<"any" | "item" | "npc">("any");
  const [targets, setTargets] = useState<{ id: number; name: string }[]>([]);
  const [operation, setOperation] = useState<BoostOperation>("multiply");
  const [operationValue, setOperationValue] = useState(2);
  const [description, setDescription] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const localTz = useLocalTz();

  const resetForm = () => {
    setEditingId(null);
    setStartAt("");
    setEndAt("");
    setEventType("any");
    setTargetType("any");
    setTargets([]);
    setOperation("multiply");
    setOperationValue(2);
    setDescription("");
  };

  const formBody = () => ({
    // datetime-local values are the admin's local wall time; send the exact
    // UTC instant so the backend never has to guess a timezone.
    start_at: new Date(startAt).toISOString(),
    end_at: new Date(endAt).toISOString(),
    event_type: eventType,
    target_type: targetType,
    target_ids: targetType === "any" ? [] : targets.map((target) => target.id),
    operation,
    operation_value: operationValue,
    description: description || null,
  });

  const submit = () =>
    startTransition(async () => {
      setError(null);
      try {
        const next =
          editingId !== null
            ? await editPointBoost(groupId, editingId, formBody())
            : await addPointBoost(groupId, formBody());
        setBoosts(next);
        resetForm();
      } catch (err) {
        setError(getErrorMessage(err));
      }
    });

  const startEdit = (b: PointBoost) => {
    setEditingId(b.id);
    setStartAt(toLocalInputValue(b.start_at));
    setEndAt(toLocalInputValue(b.end_at));
    setEventType(b.event_type);
    setTargetType(b.target_type);
    setTargets(b.target_ids.map((id, i) => ({ id, name: b.target_names[i] ?? `#${id}` })));
    setOperation(b.operation);
    setOperationValue(b.operation_value);
    setDescription(b.description);
    setError(null);
  };

  const remove = (boostId: number) =>
    startTransition(async () => {
      setError(null);
      try {
        setBoosts(await removePointBoost(groupId, boostId));
        if (editingId === boostId) resetForm();
      } catch (err) {
        setError(getErrorMessage(err));
      }
    });

  const opLabel = (b: PointBoost) =>
    b.operation === "multiply"
      ? `×${b.operation_value}`
      : b.operation === "add"
        ? `+${b.operation_value}`
        : b.operation === "add_per_member"
          ? t("+{value}/member", { value: b.operation_value })
          : `=${b.operation_value}`;

  return (
    <section className="space-y-3">
      <SectionHeading
        title={t("Timed boosts")}
        hint={t(
          "Multiply, add to, or fix the computed award during a time window — e.g. double points weekend, or bonus points for a specific boss. A boost can target several items or NPCs at once; when windows overlap, the most recently created matching boost wins (boosts never stack). 'Per clanmate present' pays its value once for each clan member the plugin sees at the drop (including the receiver): with point sharing on, every member's share gets the bonus added once; otherwise the receiver banks the whole bonus.",
        )}
      />
      {boosts.length === 0 ? (
        <EmptyState title={t("No boosts scheduled")} hint={t("Awards always use the standard rules.")} />
      ) : (
        <Card padding="p-0" className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-osrs-bronze/25 text-osrs-parchment-dark/60 border-b text-left text-xs uppercase">
                <th className="px-4 py-2.5">{t("Window")}</th>
                <th className="px-4 py-2.5">{t("Applies to")}</th>
                <th className="px-4 py-2.5">{t("Effect")}</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {boosts.map((b) => (
                <tr key={b.id} className="border-osrs-bronze/15 border-b last:border-0">
                  <td className="px-4 py-2">
                    {new Date(b.start_at).toLocaleString()} → {new Date(b.end_at).toLocaleString()}
                    {b.active && (
                      <span className="bg-osrs-green/20 text-osrs-green ml-2 rounded px-1.5 py-0.5 text-xs">
                        {t("Active")}
                      </span>
                    )}
                    {b.description && (
                      <div className="text-osrs-parchment-dark/50 text-xs">{b.description}</div>
                    )}
                  </td>
                  <td className="px-4 py-2">
                    {b.target_type === "any"
                      ? (() => {
                          const label = EVENT_TYPE_OPTIONS.find((o) => o.value === b.event_type)?.label;
                          return label ? t(label) : b.event_type;
                        })()
                      : b.target_names.length > 0
                        ? <span title={b.target_names.join(", ")}>
                            {b.target_names.slice(0, 6).join(", ")}
                            {b.target_names.length > 6 && (
                              <span className="text-osrs-parchment-dark/60">
                                {" "}
                                {t("+{count} more", { count: b.target_names.length - 6 })}
                              </span>
                            )}
                          </span>
                        : b.target_type === "item"
                          ? t("Any item")
                          : b.target_type === "npc"
                            ? t("Any NPC")
                            : t("Any {type}", { type: b.target_type })}
                  </td>
                  <td className="px-4 py-2 font-semibold">{opLabel(b)}</td>
                  <td className="space-x-3 px-4 py-2 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => startEdit(b)}
                      disabled={disabled || pending}
                      className="text-osrs-gold/90 text-xs hover:underline disabled:opacity-50"
                    >
                      {t("Edit")}
                    </button>
                    <button
                      type="button"
                      onClick={() => remove(b.id)}
                      disabled={disabled || pending}
                      className="text-osrs-red/80 text-xs hover:underline disabled:opacity-50"
                    >
                      {t("Remove")}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      <Card padding="p-4" className="space-y-3 text-sm">
        <div className="text-osrs-parchment font-medium">
          {editingId !== null ? t("Edit boost #{id}", { id: editingId }) : t("Schedule a boost")}
        </div>
        <LocalTzNote tz={localTz} what="boost" />
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2">
            <span className="text-osrs-parchment-dark/70">{t("From")}</span>
            <input
              type="datetime-local"
              value={startAt}
              disabled={disabled}
              onChange={(e) => setStartAt(e.target.value)}
              className={field}
            />
          </label>
          <label className="flex items-center gap-2">
            <span className="text-osrs-parchment-dark/70">{t("Until")}</span>
            <input
              type="datetime-local"
              value={endAt}
              disabled={disabled}
              onChange={(e) => setEndAt(e.target.value)}
              className={field}
            />
          </label>
          <select
            value={eventType}
            onChange={(e) => setEventType(e.target.value)}
            disabled={disabled}
            className={field}
          >
            {EVENT_TYPE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {t(o.label)}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap items-start gap-3">
          <select
            value={targetType}
            onChange={(e) => {
              setTargetType(e.target.value as "any" | "item" | "npc");
              setTargets([]);
            }}
            disabled={disabled}
            className={field}
          >
            <option value="any">{t("Any target")}</option>
            <option value="item">{t("Specific item(s)")}</option>
            <option value="npc">{t("Specific NPC(s)")}</option>
          </select>
          {targetType !== "any" && (
            <div className="min-w-64 flex-1 space-y-2">
              <NameSearch
                placeholder={
                  targetType === "item"
                    ? t("Search items… (pick several to share one boost)")
                    : t("Search NPCs… (pick several to share one boost)")
                }
                iconBase={targetType === "item" ? "itemdb" : "npcdb"}
                disabled={disabled}
                search={(q) =>
                  targetType === "item"
                    ? searchPointItems(groupId, q)
                    : searchPointNpcs(groupId, q)
                }
                onPick={(e) =>
                  setTargets((prev) =>
                    prev.some((target) => target.id === e.id) ? prev : [...prev, { id: e.id, name: e.name }],
                  )
                }
              />
              {targets.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {targets.map((target) => (
                    <button
                      key={target.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => setTargets((prev) => prev.filter((p) => p.id !== target.id))}
                      className="border-osrs-bronze/40 text-osrs-parchment bg-osrs-brown-dark/40 rounded border px-2 py-1 text-xs"
                      title={t("Remove")}
                    >
                      {target.name} <span className="text-osrs-parchment-dark/50">✕</span>
                    </button>
                  ))}
                  {targets.length > 1 && (
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => setTargets([])}
                      className="text-osrs-parchment-dark/60 px-1 text-xs hover:underline"
                    >
                      {t("{count} selected · clear all", { count: targets.length })}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
          <select
            value={operation}
            onChange={(e) => setOperation(e.target.value as BoostOperation)}
            disabled={disabled}
            className={field}
          >
            <option value="multiply">{t("Multiply award by")}</option>
            <option value="add">{t("Add to award")}</option>
            <option value="set">{t("Set award to")}</option>
            <option value="add_per_member">{t("Add per clanmate present")}</option>
          </select>
          <QuantityInput
            min={0}
            value={operationValue}
            disabled={disabled}
            onChange={setOperationValue}
            className={`${field} w-24`}
          />
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t("Label (optional, e.g. Double-points weekend)")}
            disabled={disabled}
            className={`${field} flex-1`}
          />
          <button
            type="button"
            onClick={submit}
            disabled={
              disabled || pending || !startAt || !endAt || (targetType !== "any" && targets.length === 0)
            }
            className="bg-osrs-gold/90 text-osrs-brown-dark rounded px-4 py-2 font-semibold hover:bg-osrs-gold disabled:opacity-50"
          >
            {editingId !== null ? t("Save changes") : t("Schedule boost")}
          </button>
          {editingId !== null && (
            <button
              type="button"
              onClick={resetForm}
              disabled={pending}
              className="text-osrs-parchment-dark/70 rounded px-3 py-2 text-sm hover:underline"
            >
              {t("Cancel")}
            </button>
          )}
        </div>
      </Card>
      {error && <Alert variant="error">{error}</Alert>}
    </section>
  );
}

/* --- Seasons ------------------------------------------------------------------------ */

function SeasonsSection({
  groupId,
  initial,
  disabled,
}: {
  groupId: number;
  initial: PointSeason[];
  disabled: boolean;
}) {
  const t = useT();
  const [seasons, setSeasons] = useState(initial);
  const [name, setName] = useState("");
  const [startAt, setStartAt] = useState("");
  const [endAt, setEndAt] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const localTz = useLocalTz();

  const add = () =>
    startTransition(async () => {
      setError(null);
      try {
        const season = await addPointSeason(groupId, {
          name: name.trim(),
          // Exact UTC instants — the backend honors the offset (same
          // contract as boosts).
          start_at: new Date(startAt).toISOString(),
          end_at: new Date(endAt).toISOString(),
        });
        setSeasons((prev) => [season, ...prev]);
        setName("");
      } catch (err) {
        setError(getErrorMessage(err));
      }
    });

  const remove = (seasonId: number) =>
    startTransition(async () => {
      setError(null);
      try {
        await removePointSeason(groupId, seasonId);
        setSeasons((prev) => prev.filter((s) => s.id !== seasonId));
      } catch (err) {
        setError(getErrorMessage(err));
      }
    });

  return (
    <section className="space-y-3">
      <SectionHeading
        title={t("Leaderboard seasons")}
        hint={t(
          "Named time windows (a recruitment drive, a quarterly competition) that appear as selectable views on your points leaderboard, alongside the standard daily / weekly / monthly / all-time views.",
        )}
      />
      {seasons.length === 0 ? (
        <EmptyState
          title={t("No seasons defined")}
          hint={t("The leaderboard offers daily, weekly, monthly and all-time views by default.")}
        />
      ) : (
        <Card padding="p-0">
          <ul className="divide-osrs-bronze/15 divide-y text-sm">
            {seasons.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                <div>
                  <span className="text-osrs-parchment font-medium">{s.name}</span>
                  {s.active && (
                    <span className="bg-osrs-green/20 text-osrs-green ml-2 rounded px-1.5 py-0.5 text-xs">
                      {t("Active")}
                    </span>
                  )}
                  <div className="text-osrs-parchment-dark/50 text-xs">
                    {s.start_at ? new Date(s.start_at).toLocaleString() : "?"} →{" "}
                    {s.end_at ? new Date(s.end_at).toLocaleString() : "?"}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Link
                    href={`/groups/${groupId}/points/leaderboard?period=season:${s.id}` as Route}
                    className="text-osrs-gold-bright text-xs hover:underline"
                  >
                    {t("View standings")}
                  </Link>
                  <button
                    type="button"
                    onClick={() => remove(s.id)}
                    disabled={disabled || pending}
                    className="text-osrs-red/80 text-xs hover:underline disabled:opacity-50"
                  >
                    {t("Delete")}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Card padding="p-4" className="space-y-3 text-sm">
        <LocalTzNote tz={localTz} what="season" />
        <div className="flex flex-wrap items-center gap-3">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t("Season name (e.g. Summer Comp 2026)")}
          disabled={disabled}
          className={`${field} min-w-56 flex-1`}
        />
        <input
          type="datetime-local"
          value={startAt}
          disabled={disabled}
          onChange={(e) => setStartAt(e.target.value)}
          className={field}
        />
        <span className="text-osrs-parchment-dark/50">→</span>
        <input
          type="datetime-local"
          value={endAt}
          disabled={disabled}
          onChange={(e) => setEndAt(e.target.value)}
          className={field}
        />
        <button
          type="button"
          onClick={add}
          disabled={disabled || pending || !name.trim() || !startAt || !endAt}
          className="bg-osrs-gold/90 text-osrs-brown-dark rounded px-4 py-2 font-semibold hover:bg-osrs-gold disabled:opacity-50"
        >
          {t("Create season")}
        </button>
        </div>
      </Card>
      {error && <Alert variant="error">{error}</Alert>}
    </section>
  );
}

/* --- Manual adjustments --------------------------------------------------------------- */

function AdjustSection({ groupId, disabled }: { groupId: number; disabled: boolean }) {
  const t = useT();
  const [player, setPlayer] = useState<{ id: number; name: string } | null>(null);
  const [amount, setAmount] = useState(0);
  const [reason, setReason] = useState("");
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = () =>
    startTransition(async () => {
      setError(null);
      setResult(null);
      if (!player) return;
      try {
        const res = await adjustPoints(groupId, {
          player_id: player.id,
          amount,
          reason: reason.trim(),
        });
        const vars = {
          amount: Math.abs(res.amount).toLocaleString(),
          name: res.player_name,
          total: res.new_total.toLocaleString(),
        };
        setResult(
          res.amount > 0
            ? t("Added {amount} point(s) to {name}. New balance: {total}.", vars)
            : t("Removed {amount} point(s) from {name}. New balance: {total}.", vars),
        );
        setAmount(0);
        setReason("");
        setPlayer(null);
      } catch (err) {
        setError(getErrorMessage(err));
      }
    });

  return (
    <section className="space-y-3">
      <SectionHeading
        title={t("Manual adjustment")}
        hint={t(
          "Add or remove points for a member (use a negative amount to remove). Every adjustment is recorded in the audit log — same as the Discord /add-group-points and /remove-group-points commands.",
        )}
      />
      <Card padding="p-4" className="flex flex-wrap items-start gap-3 text-sm">
        <div className="min-w-56 flex-1">
          {player ? (
            <button
              type="button"
              onClick={() => setPlayer(null)}
              className="border-osrs-bronze/40 text-osrs-parchment w-full rounded border px-3 py-2 text-left"
            >
              {player.name} <span className="text-osrs-parchment-dark/50">✕</span>
            </button>
          ) : (
            <NameSearch
              placeholder={t("Search a member's RSN…")}
              disabled={disabled}
              search={(q) => searchPointPlayers(groupId, q)}
              onPick={(e) => setPlayer({ id: e.id, name: e.name })}
            />
          )}
        </div>
        <label className="flex items-center gap-2">
          <span className="text-osrs-parchment-dark/70">{t("Amount (±)")}</span>
          <QuantityInput
            min={null}
            value={amount}
            emptyAs={0}
            placeholder="±0"
            disabled={disabled}
            onChange={setAmount}
            className={`${field} w-32`}
          />
        </label>
        <input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder={t("Reason (3–120 characters, shown in history)")}
          disabled={disabled}
          className={`${field} min-w-64 flex-1`}
        />
        <button
          type="button"
          onClick={submit}
          disabled={disabled || pending || !player || amount === 0 || reason.trim().length < 3}
          className="bg-osrs-gold/90 text-osrs-brown-dark rounded px-4 py-2 font-semibold hover:bg-osrs-gold disabled:opacity-50"
        >
          {pending ? t("Applying…") : t("Apply adjustment")}
        </button>
      </Card>
      {result && <Alert variant="success">{result}</Alert>}
      {error && <Alert variant="error">{error}</Alert>}
    </section>
  );
}

/* --- History ------------------------------------------------------------------------------ */

function HistorySection({
  groupId,
  initial,
}: {
  groupId: number;
  initial: PointsHistoryPage;
}) {
  const t = useT();
  const [page, setPage] = useState(initial);
  const [pageNum, setPageNum] = useState(1);
  const [manualOnly, setManualOnly] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const load = (nextPage: number, manual: boolean) =>
    startTransition(async () => {
      setError(null);
      try {
        const data = await loadPointsHistory(groupId, {
          page: nextPage,
          limit: 25,
          manual: manual || undefined,
        });
        setPage(data);
        setPageNum(nextPage);
        setManualOnly(manual);
      } catch (err) {
        setError(getErrorMessage(err));
      }
    });

  const totalPages = Math.max(1, Math.ceil(page.meta.total / page.meta.limit));

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SectionHeading title={t("Award history")} hint={t("Every point award and manual adjustment.")} />
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={manualOnly}
            onChange={(e) => load(1, e.target.checked)}
          />
          <span className="text-osrs-parchment-dark/70">{t("Manual adjustments only")}</span>
        </label>
      </div>
      {page.entries.length === 0 ? (
        <EmptyState title={t("No point awards yet")} hint={t("Awards appear here as members earn points.")} />
      ) : (
        <Card padding="p-0" className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-osrs-bronze/25 text-osrs-parchment-dark/60 border-b text-left text-xs uppercase">
                <th className="px-4 py-2.5">{t("When")}</th>
                <th className="px-4 py-2.5">{t("Player")}</th>
                <th className="px-4 py-2.5">{t("Points")}</th>
                <th className="px-4 py-2.5">{t("Reason")}</th>
              </tr>
            </thead>
            <tbody>
              {page.entries.map((e) => (
                <tr key={e.id} className="border-osrs-bronze/15 border-b last:border-0">
                  <td className="text-osrs-parchment-dark/70 whitespace-nowrap px-4 py-2">
                    {e.date ? new Date(e.date).toLocaleString() : "—"}
                  </td>
                  <td className="px-4 py-2">{e.player_name}</td>
                  <td
                    className={`px-4 py-2 font-semibold ${e.amount < 0 ? "text-osrs-red" : "text-osrs-green"}`}
                  >
                    {e.amount > 0 ? `+${e.amount.toLocaleString()}` : e.amount.toLocaleString()}
                  </td>
                  <td className="text-osrs-parchment-dark/80 px-4 py-2">
                    {e.reason}
                    {e.manual && (
                      <span className="bg-osrs-gold/15 text-osrs-gold-bright ml-2 rounded px-1.5 py-0.5 text-xs">
                        {t("Manual")}
                      </span>
                    )}
                    {/* Paid by an event's clan-point awards (web114a). */}
                    {e.event_id != null && (
                      <Link
                        href={`/events/${e.event_id}` as Route}
                        className="ml-2 rounded bg-sky-400/15 px-1.5 py-0.5 text-xs text-sky-400 hover:underline"
                      >
                        {t("Event")}
                      </Link>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {error && <Alert variant="error">{error}</Alert>}
      {totalPages > 1 && (
        <div className="flex items-center gap-3 text-sm">
          <button
            type="button"
            onClick={() => load(pageNum - 1, manualOnly)}
            disabled={pending || pageNum <= 1}
            className="text-osrs-gold-bright disabled:text-osrs-parchment-dark/30 hover:underline"
          >
            {t("← Newer")}
          </button>
          <span className="text-osrs-parchment-dark/60">
            {t("Page {page} of {total}", { page: pageNum, total: totalPages })}
          </span>
          <button
            type="button"
            onClick={() => load(pageNum + 1, manualOnly)}
            disabled={pending || pageNum >= totalPages}
            className="text-osrs-gold-bright disabled:text-osrs-parchment-dark/30 hover:underline"
          >
            {t("Older →")}
          </button>
        </div>
      )}
    </section>
  );
}

/* --- Danger zone ---------------------------------------------------------------------------- */

function DangerSection({ groupId }: { groupId: number }) {
  const t = useT();
  const [confirm, setConfirm] = useState("");
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const reset = () =>
    startTransition(async () => {
      setError(null);
      setResult(null);
      try {
        const res = await resetGroupPoints(groupId);
        setResult(t("Points reset. Removed {count} award rows.", { count: res.deleted.toLocaleString() }));
        setConfirm("");
      } catch (err) {
        setError(getErrorMessage(err));
      }
    });

  return (
    <section className="space-y-3">
      <SectionHeading title={t("Danger zone")} />
      <Card padding="p-4" className="border-osrs-red/30 flex flex-wrap items-center gap-3 text-sm">
        <div className="min-w-64 flex-1">
          <div className="text-osrs-parchment font-medium">{t("Reset all points")}</div>
          <p className="text-osrs-parchment-dark/60 text-xs">
            {t(
              "Permanently deletes every point award for this group — including manual adjustments. Rules and settings are kept. This cannot be undone.",
            )}
          </p>
        </div>
        <input
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          placeholder={t('Type "RESET" to confirm')}
          className={`${field} w-48`}
        />
        <button
          type="button"
          onClick={reset}
          disabled={pending || confirm.trim().toUpperCase() !== "RESET"}
          className="bg-osrs-red/80 hover:bg-osrs-red rounded px-4 py-2 font-semibold text-white disabled:opacity-50"
        >
          {pending ? t("Resetting…") : t("Reset points")}
        </button>
      </Card>
      {result && <Alert variant="success">{result}</Alert>}
      {error && <Alert variant="error">{error}</Alert>}
    </section>
  );
}
