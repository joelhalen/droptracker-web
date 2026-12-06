"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  MAX_SPLIT_SIZE,
  type EventMetaEntry,
  type ManualPolicyNotice,
  type ManualSubmission,
  type Me,
} from "@droptracker/api-types";
import {
  manualPreflight,
  searchItems,
  searchNpcs,
  submitDrop,
} from "@/app/(site)/(dashboard)/submit/actions";
import { getErrorMessage } from "@/lib/errors";
import { isVestigeName } from "@/lib/events";
import { ItemNpcPicker, type PickerEntry } from "@/components/item-npc-picker";
import { Alert, Button, FileInput } from "@/components/ui";
import { GpInput } from "@/components/gp-input";
import { QuantityInput } from "@/components/quantity-input";
import { msg, rich, type Translator } from "@/lib/i18n";
import { makeTranslator } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/areas/account";

/** The exported pure helpers below take an optional translator; English without one. */
const ENGLISH = makeTranslator("en", null);

const MAX_PROOF_BYTES = 10 * 1024 * 1024; // 10 MB — client-side sanity cap, not enforced server-side.

type ProofState =
  | { status: "idle" }
  | { status: "uploading" }
  | { status: "done"; key: string; publicUrl: string; previewUrl: string }
  | { status: "error"; message: string };

type SubType = ManualSubmission["type"];

const TYPES: { value: SubType; label: string; hint: string }[] = [
  { value: "drop", label: msg("Drop"), hint: msg("Loot you received from an NPC or boss") },
  { value: "clog", label: msg("Collection log"), hint: msg("A new collection log unlock") },
  { value: "pb", label: msg("Personal best"), hint: msg("A new best kill time") },
  { value: "ca", label: msg("Combat achievement"), hint: msg("A completed CA task") },
  { value: "pet", label: msg("Pet"), hint: msg("A pet drop") },
];

const CA_TIERS = ["easy", "medium", "hard", "elite", "master", "grandmaster"] as const;

/**
 * Parse a human kill-time string to milliseconds. Accepts "1:23.40",
 * "0:45", "1:02:03.6" and plain seconds ("83.4"). Returns null when the
 * string doesn't parse or is non-positive.
 */
export function parseKillTimeMs(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  if (!/^\d+(:\d{1,2}){0,2}(\.\d{1,3})?$/.test(s)) return null;
  const [main = "", frac = ""] = s.split(".");
  const parts = main.split(":").map(Number);
  if (parts.some((n) => Number.isNaN(n))) return null;
  let seconds = 0;
  for (const p of parts) seconds = seconds * 60 + p;
  const ms = seconds * 1000 + (frac ? Math.round(Number(`0.${frac}`) * 1000) : 0);
  return ms > 0 ? ms : null;
}

function formatMs(ms: number): string {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  const tenths = Math.round((ms % 1000) / 100);
  const secStr = `${String(sec).padStart(2, "0")}${tenths ? `.${tenths}` : ""}`;
  return h ? `${h}:${String(m).padStart(2, "0")}:${secStr}` : `${m}:${secStr}`;
}

const MAX_RSN_LENGTH = 12; // OSRS display names cap at 12 characters

/**
 * Parse the "split with" box into RSNs, dropping blanks, duplicates and the
 * receiver themselves. The receiver is filtered here as well as server-side:
 * the account is already known from the player picker, so counting them twice
 * would shrink everyone's share. Mirrors `parse_split_players` in
 * data/submissions/manual_discord.py.
 */
export function parseSplitNames(raw: string, receiverName: string): string[] {
  const key = (s: string) => s.trim().toLowerCase().replace(/_/g, " ");
  const receiverKey = key(receiverName);
  const seen = new Set<string>();
  return raw
    .split(/[,\n]/)
    .map((s) => s.trim())
    .filter((s) => {
      if (!s || key(s) === receiverKey || seen.has(key(s))) return false;
      seen.add(key(s));
      return true;
    });
}

/**
 * The real party size, receiver included — NOT `named + 1` whenever a share
 * went to someone untracked, which is the entire reason it's a separate field.
 * A blank box means "exactly the people I named"; blank with nobody named means
 * there's no split to record.
 */
export function resolveSplitSize(typed: string, namedCount: number): number | undefined {
  const n = Number(typed);
  if (typed.trim() && Number.isFinite(n)) return Math.floor(n);
  return namedCount ? namedCount + 1 : undefined;
}

/** Mirrors the server-side checks in web_api/routes/submissions.py::_parse_split. */
export function splitValidationError(
  size: number | undefined,
  names: string[],
  t: Translator = ENGLISH,
): string | null {
  if (size == null) return null;
  if (size < 2 || size > MAX_SPLIT_SIZE)
    return t("A split has to be between 2 and {max} players.", { max: MAX_SPLIT_SIZE });
  if (size < names.length + 1)
    return t("You listed {count} other player(s), so the split is at least {min} ways.", {
      count: names.length,
      min: names.length + 1,
    });
  const tooLong = names.find((n) => n.length > MAX_RSN_LENGTH);
  return tooLong ? t("“{name}” isn't a valid RuneScape name.", { name: tooLong }) : null;
}

/**
 * Whether a drop source is a raid reward chest, any mode. Raid loot has to say
 * who was in the raid. Mirrors `is_raid_source` in the backend's
 * data/submissions/manual_policy.py, which enforces the same rule.
 */
const RAID_SOURCE = /^(the\s+)?(theatre of blood|tombs of amascut|chambers of xeric|fractured archive)\b/i;

export function isRaidSource(npcName: string | undefined | null): boolean {
  return !!npcName && RAID_SOURCE.test(npcName.trim());
}

/** Plain-English preview, so the shares going to untracked players are visible
 * before submitting rather than surprising anyone on the leaderboard after. */
export function describeSplit(
  size: number,
  namedCount: number,
  perShare: number | null,
  t: Translator = ENGLISH,
): string {
  const untracked = size - namedCount - 1;
  const amount = perShare != null ? perShare.toLocaleString() : null;
  if (untracked > 0) {
    return amount != null
      ? t.plural(
          untracked,
          "Split {size} ways ({amount} gp each) — {count} share to players not tracked here, credited to nobody.",
          "Split {size} ways ({amount} gp each) — {count} shares to players not tracked here, credited to nobody.",
          { size, amount },
        )
      : t.plural(
          untracked,
          "Split {size} ways — {count} share to players not tracked here, credited to nobody.",
          "Split {size} ways — {count} shares to players not tracked here, credited to nobody.",
          { size },
        );
  }
  return amount != null
    ? t("Split {size} ways ({amount} gp each).", { size, amount })
    : t("Split {size} ways.", { size });
}

/**
 * How the form talks to the backend. The website uses Server Actions and its
 * cookie session; the Discord Activity (an iframe with a bearer token and no
 * cookies) passes its own BFF-backed transport. Both end at the same Web API
 * endpoints, so a submission behaves the same whichever surface sent it.
 */
export type SubmitTransport = {
  submit: (
    input: ManualSubmission,
  ) => Promise<{ ok: true; id: number } | { ok: false; error: string }>;
  preflight: (playerId: number) => Promise<{ notices: ManualPolicyNotice[] }>;
  searchItems: (q: string) => Promise<EventMetaEntry[]>;
  searchNpcs: (q: string) => Promise<EventMetaEntry[]>;
  uploadProof: (file: File) => Promise<{ key: string; public_url: string }>;
};

const SITE_TRANSPORT: SubmitTransport = {
  submit: submitDrop,
  preflight: manualPreflight,
  searchItems,
  searchNpcs,
  async uploadProof(file) {
    // POST same-origin to our BFF, which stores the image in B2 server-side.
    // (A direct browser→B2 PUT is blocked by the bucket's CORS policy.)
    const form = new FormData();
    form.set("file", file);
    const res = await fetch("/api/uploads/proof", { method: "POST", body: form });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new Error(body?.error || `Upload failed (${res.status}).`);
    }
    return (await res.json()) as { key: string; public_url: string };
  },
};

export function SubmitForm({
  players,
  transport = SITE_TRANSPORT,
}: {
  players: Me["players"];
  transport?: SubmitTransport;
}) {
  const t = useT();
  const [pending, startTransition] = useTransition();
  const [, startUpload] = useTransition();
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [proof, setProof] = useState<ProofState>({ status: "idle" });
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [type, setType] = useState<SubType>("drop");
  const [playerId, setPlayerId] = useState<number>(players[0]?.id ?? 0);
  const [item, setItem] = useState<PickerEntry[]>([]);
  const [npc, setNpc] = useState<PickerEntry[]>([]);
  // 0 means "not stated" — the backend looks the GE price up instead.
  const [value, setValue] = useState<number>(0);
  const [quantity, setQuantity] = useState<number>(1);
  const [killTime, setKillTime] = useState<string>("");
  const [teamSize, setTeamSize] = useState<string>("");
  const [caTask, setCaTask] = useState<string>("");
  const [caTier, setCaTier] = useState<(typeof CA_TIERS)[number]>("easy");
  const [kc, setKc] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [wasSplit, setWasSplit] = useState<boolean>(false);
  // Raid loot only: who was in the raid. Required, because a manual submission
  // has no party for the server to read, and a blank split scored a team raid
  // as solo.
  const [raidParty, setRaidParty] = useState<"" | "solo" | "team">("");
  // DT2 vestiges only: the submitter confirms it was the vestige itself. A
  // Gold ring filed as its vestige put the vestige's price on the player's
  // loot (bug #262); events already count a ring as the vestige.
  const [vestigeItself, setVestigeItself] = useState<boolean>(false);
  const [splitWith, setSplitWith] = useState<string>("");
  const [splitSize, setSplitSize] = useState<string>("");
  const [proofKey, setProofKey] = useState<string | undefined>(undefined);
  const [notices, setNotices] = useState<ManualPolicyNotice[]>([]);

  const timeMs = useMemo(() => parseKillTimeMs(killTime), [killTime]);

  // Warn about clans that hold/disable this account's manual submissions
  // (suggestion #45). Refetched whenever the selected account changes.
  useEffect(() => {
    if (!playerId) {
      setNotices([]);
      return;
    }
    let cancelled = false;
    transport
      .preflight(playerId)
      .then((r) => !cancelled && setNotices(r.notices))
      .catch(() => !cancelled && setNotices([]));
    return () => {
      cancelled = true;
    };
  }, [playerId, transport]);

  const onFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_PROOF_BYTES) {
      setProof({ status: "error", message: t("Image is too large (max 10 MB).") });
      return;
    }

    const previewUrl = URL.createObjectURL(file);
    setProof({ status: "uploading" });
    startUpload(async () => {
      try {
        const { key, public_url } = await transport.uploadProof(file);
        setProof({ status: "done", key, publicUrl: public_url, previewUrl });
        setProofKey(key);
      } catch (err) {
        URL.revokeObjectURL(previewUrl);
        setProof({
          status: "error",
          message: getErrorMessage(err, t("Couldn't upload the image. Try again.")),
        });
      }
    });
  };

  const removeProof = () => {
    if (proof.status === "done") URL.revokeObjectURL(proof.previewUrl);
    setProof({ status: "idle" });
    setProofKey(undefined);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  // Per-type required inputs — mirrors the server-side validation so the
  // button only lights up once the submission can actually succeed.
  const isRaid = type === "drop" && isRaidSource(npc[0]?.name);
  const splitOn = isRaid ? raidParty === "team" : wasSplit;
  const isVestige = type === "drop" && isVestigeName(item[0]?.name ?? "");

  const missing: string | null = (() => {
    switch (type) {
      case "drop":
        if (!item.length) return t("Pick the item you received.");
        if (!npc.length) return t("Pick the NPC or boss it came from.");
        if (isRaid && !raidParty) return t("Say whether you did this raid solo or with a team.");
        if (isRaid && raidParty === "team" && !splitWith.trim() && !splitSize.trim())
          return t("List who you split it with, or how many ways it went.");
        if (isVestige && !vestigeItself)
          return t("Confirm this was the vestige itself, not a Gold ring.");
        return null;
      case "clog":
        return item.length ? null : t("Pick the collection log item.");
      case "pb":
        if (!npc.length) return t("Pick the boss.");
        if (!killTime.trim()) return t("Enter the kill time.");
        if (timeMs == null) return t("Kill time looks wrong — try a format like 1:23.40.");
        return null;
      case "ca":
        return caTask.trim() ? null : t("Enter the combat achievement task name.");
      case "pet":
        return item.length ? null : t("Pick the pet.");
    }
  })();

  const receiverName = players.find((p) => p.id === playerId)?.name ?? "";
  const splitNames = useMemo(
    () => parseSplitNames(splitWith, receiverName),
    [splitWith, receiverName],
  );
  const resolvedSplitSize = useMemo(
    () => (splitOn ? resolveSplitSize(splitSize, splitNames.length) : undefined),
    [splitOn, splitSize, splitNames],
  );
  const splitError = splitOn ? splitValidationError(resolvedSplitSize, splitNames, t) : null;
  const splitPreview = (() => {
    if (!splitOn || splitError || resolvedSplitSize == null) return null;
    const perShare =
      value > 0 ? Math.floor((value * Math.max(1, quantity)) / resolvedSplitSize) : null;
    return describeSplit(resolvedSplitSize, splitNames.length, perShare, t);
  })();

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResult(null);

    // Only the fields the selected type uses are sent — switching types never
    // leaks stale inputs from another type into the payload.
    const payload: ManualSubmission = { type, player_id: playerId, quantity: 1 };
    if (notes.trim()) payload.notes = notes.trim();
    if (proofKey) payload.proof_upload_key = proofKey;
    if (type === "drop") {
      payload.item_name = item[0]?.name;
      if (item[0]?.id != null) payload.item_id = item[0].id;
      payload.npc_name = npc[0]?.name;
      payload.quantity = Math.max(1, quantity);
      if (value > 0) payload.value = value;
      if (splitOn && resolvedSplitSize != null) {
        if (splitNames.length) payload.split_players = splitNames;
        payload.split_size = resolvedSplitSize;
      }
      if (isRaid && raidParty === "solo") payload.raid_solo = true;
      if (isVestige && vestigeItself) payload.vestige_confirmed = true;
    } else if (type === "clog") {
      payload.item_name = item[0]?.name;
      if (item[0]?.id != null) payload.item_id = item[0].id;
      if (npc[0]?.name) payload.npc_name = npc[0].name;
      if (kc.trim() && Number(kc) >= 0) payload.kc = Math.floor(Number(kc));
    } else if (type === "pb") {
      payload.npc_name = npc[0]?.name;
      payload.time_ms = timeMs ?? undefined;
      if (teamSize.trim() && Number(teamSize) >= 1) payload.team_size = Math.floor(Number(teamSize));
    } else if (type === "ca") {
      payload.task = caTask.trim();
      payload.tier = caTier;
    } else if (type === "pet") {
      payload.item_name = item[0]?.name;
      if (item[0]?.id != null) payload.item_id = item[0].id;
      if (npc[0]?.name) payload.npc_name = npc[0].name;
      if (kc.trim() && Number(kc) >= 0) payload.kc = Math.floor(Number(kc));
    }

    startTransition(async () => {
      const res = await transport.submit(payload);
      if (res.ok) {
        setResult(t("Submitted (#{id}).", { id: res.id }));
        removeProof();
        setNotes("");
      } else {
        setError(res.error);
      }
    });
  };

  const field = "border-osrs-bronze/40 bg-osrs-brown-dark/40 rounded border px-3 py-2 text-sm w-full";
  const label = "mb-1 block text-sm font-medium";
  const hint = "text-osrs-parchment-dark/50 mt-1 text-xs";

  const itemLabel =
    type === "clog" ? t("Collection log item") : type === "pet" ? t("Pet") : t("Item received");
  const npcLabel =
    type === "pb"
      ? t("Boss")
      : type === "drop"
        ? t("Source NPC / boss")
        : t("Source NPC / boss (optional)");

  return (
    <form onSubmit={onSubmit} className="max-w-2xl space-y-4">
      <div>
        <span className={label}>{t("What are you submitting?")}</span>
        <div className="flex flex-wrap gap-2">
          {TYPES.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => {
                setType(opt.value);
                setResult(null);
                setError(null);
              }}
              title={t(opt.hint)}
              className={`rounded border px-3 py-1.5 text-sm transition-colors ${
                type === opt.value
                  ? "border-osrs-gold bg-osrs-gold/15 text-osrs-gold-bright"
                  : "border-osrs-bronze/40 bg-osrs-brown-dark/40 text-osrs-parchment hover:border-osrs-gold/50"
              }`}
            >
              {t(opt.label)}
            </button>
          ))}
        </div>
        <p className={hint}>
          {(() => {
            const typeHint = TYPES.find((opt) => opt.value === type)?.hint;
            return typeHint ? t(typeHint) : null;
          })()}
        </p>
      </div>

      <label className="block sm:max-w-md">
        <span className={label}>{t("Account")}</span>
        <select value={playerId} onChange={(e) => setPlayerId(Number(e.target.value))} className={field}>
          {players.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>

      {notices.length > 0 && (
        <div className="border-osrs-gold/40 bg-osrs-gold/10 text-osrs-parchment-dark/90 space-y-1 rounded border px-3 py-2 text-xs">
          <p className="text-osrs-gold-bright font-medium">{t("Heads up about manual submissions:")}</p>
          <ul className="list-disc space-y-0.5 pl-4">
            {notices.map((n) => (
              <li key={n.group_id}>
                {rich(
                  t,
                  "<group>{name}</group>: your submission {message}.",
                  { group: (c) => <span className="text-osrs-parchment">{c}</span> },
                  { name: n.group_name, message: n.message },
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {type !== "ca" && type !== "pb" && (
        <div>
          <span className={label}>{itemLabel}</span>
          <ItemNpcPicker
            kind="item"
            mode="single"
            selected={item}
            onChange={setItem}
            search={transport.searchItems}
            placeholder={type === "pet" ? t("Search pets… (e.g. Vorki)") : t("Search items…")}
          />
        </div>
      )}

      {type !== "ca" && (
        <div>
          <span className={label}>{npcLabel}</span>
          <ItemNpcPicker
            kind="npc"
            mode="single"
            selected={npc}
            onChange={setNpc}
            search={transport.searchNpcs}
            placeholder={type === "pb" ? t("Search bosses…") : t("Search NPCs / bosses…")}
          />
        </div>
      )}

      {type === "drop" && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="block">
            <span className={label}>{t("Value (GP, optional)")}</span>
            <GpInput
              min={0}
              emptyAs={0}
              value={value}
              onChange={setValue}
              className={field}
              placeholder={t("Leave blank to use the GE price")}
              hint={t("Uses the GE price")}
            />
          </label>
          <label className="block">
            <span className={label}>{t("Quantity")}</span>
            <QuantityInput min={1} value={quantity} onChange={setQuantity} className={field} />
          </label>
        </div>
      )}

      {isVestige && (
        <div className="border-osrs-bronze/30 space-y-2 rounded border p-3 text-sm">
          <p className="text-osrs-parchment-dark/80">
            {rich(
              t,
              "A vestige only drops after two Gold ring rolls at its boss. Got a Gold ring? Submit the <strong>Gold ring</strong> instead: events count it as the vestige, and your loot gets the ring's real value.",
              { strong: (c) => <strong>{c}</strong> },
            )}
          </p>
          <label className="flex items-center gap-2 font-medium">
            <input
              type="checkbox"
              checked={vestigeItself}
              onChange={(e) => setVestigeItself(e.target.checked)}
            />
            {t("This was the vestige itself, not a Gold ring")}
          </label>
        </div>
      )}

      {type === "drop" && (
        <div className="border-osrs-bronze/30 space-y-3 rounded border p-3">
          {isRaid ? (
            <fieldset className="space-y-1.5">
              <legend className="text-sm font-medium">{t("Who was in the raid?")}</legend>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="raid-party"
                  checked={raidParty === "solo"}
                  onChange={() => setRaidParty("solo")}
                />
                {t("Just me")}
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="raid-party"
                  checked={raidParty === "team"}
                  onChange={() => setRaidParty("team")}
                />
                {t("A team (the loot is split)")}
              </label>
            </fieldset>
          ) : (
            <label className="flex items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                checked={wasSplit}
                onChange={(e) => setWasSplit(e.target.checked)}
              />
              {t("This drop was split with other players")}
            </label>
          )}
          {splitOn && (
            <>
              <label className="block">
                <span className={label}>{t("Split with")}</span>
                <input
                  value={splitWith}
                  onChange={(e) => setSplitWith(e.target.value)}
                  className={field}
                  placeholder={t("RSNs, comma-separated — don't include yourself")}
                />
                <p className={hint}>
                  {splitNames.length
                    ? t.plural(
                        splitNames.length,
                        "{count} other player: {names}",
                        "{count} other players: {names}",
                        { names: splitNames.join(", ") },
                      )
                    : t("Leave blank if nobody else you split with is on the DropTracker.")}
                </p>
              </label>
              <label className="block">
                <span className={label}>{t("Split how many ways?")}</span>
                <input
                  type="number"
                  min={2}
                  max={MAX_SPLIT_SIZE}
                  value={splitSize}
                  onChange={(e) => setSplitSize(e.target.value)}
                  className={field}
                  placeholder={String(splitNames.length + 1)}
                />
                <p className={hint}>
                  {t(
                    "Counting yourself. Set this higher than the names above if some of the people you split with aren't tracked here — their share still comes out of everyone's cut.",
                  )}
                </p>
              </label>
              {splitPreview && <p className="text-osrs-gold text-xs">{splitPreview}</p>}
            </>
          )}
        </div>
      )}

      {type === "pb" && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="block">
            <span className={label}>{t("Kill time")}</span>
            <input
              value={killTime}
              onChange={(e) => setKillTime(e.target.value)}
              className={field}
              placeholder={t("e.g. 1:23.40")}
            />
            <p className={hint}>
              {timeMs != null
                ? t("Reads as {time}", { time: formatMs(timeMs) })
                : t("minutes:seconds — decimals allowed")}
            </p>
          </label>
          <label className="block">
            <span className={label}>{t("Team size (optional)")}</span>
            <input
              type="number"
              min={1}
              value={teamSize}
              onChange={(e) => setTeamSize(e.target.value)}
              className={field}
              placeholder={t("Solo")}
            />
          </label>
        </div>
      )}

      {type === "ca" && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="block">
            <span className={label}>{t("Task name")}</span>
            <input
              value={caTask}
              onChange={(e) => setCaTask(e.target.value)}
              className={field}
              placeholder={t("e.g. Perfect Zulrah")}
              maxLength={120}
            />
          </label>
          <label className="block">
            <span className={label}>{t("Tier")}</span>
            <select
              value={caTier}
              onChange={(e) => setCaTier(e.target.value as (typeof CA_TIERS)[number])}
              className={field}
            >
              {CA_TIERS.map((tier) => (
                <option key={tier} value={tier}>
                  {tier.charAt(0).toUpperCase() + tier.slice(1)}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      {(type === "clog" || type === "pet") && (
        <label className="block sm:max-w-xs">
          <span className={label}>{t("Kill count (optional)")}</span>
          <input
            type="number"
            min={0}
            value={kc}
            onChange={(e) => setKc(e.target.value)}
            className={field}
            placeholder={t("KC when it dropped")}
          />
        </label>
      )}

      <label className="block">
        <span className={label}>{t("Notes (optional)")}</span>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className={field}
          rows={2}
          maxLength={500}
        />
      </label>

      <div className="block">
        <span className={label}>{t("Screenshot proof (optional)")}</span>
        {proof.status === "done" ? (
          <div className="flex items-center gap-3">
            <img
              src={proof.previewUrl}
              alt={t("Proof preview")}
              className="border-osrs-bronze/40 h-16 w-16 rounded border object-cover"
            />
            <button
              type="button"
              onClick={removeProof}
              className="text-osrs-parchment-dark/60 hover:text-osrs-red text-sm"
            >
              {t("Remove")}
            </button>
          </div>
        ) : (
          <FileInput
            ref={fileInputRef}
            accept="image/png,image/jpeg,image/webp,image/gif"
            onChange={onFileSelected}
            disabled={proof.status === "uploading"}
          />
        )}
        {proof.status === "uploading" && (
          <p className="text-osrs-parchment-dark/60 mt-1 text-xs">{t("Uploading…")}</p>
        )}
        {proof.status === "error" && <p className="text-osrs-red mt-1 text-xs">{proof.message}</p>}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="submit"
          variant="secondary"
          disabled={
            pending || proof.status === "uploading" || !playerId || missing != null || splitError != null
          }
        >
          {pending ? t("Submitting…") : t("Submit")}
        </Button>
        {missing && !pending && (
          <span className="text-osrs-parchment-dark/60 text-xs">{missing}</span>
        )}
        {result && <span className="text-osrs-green text-sm">{result}</span>}
      </div>
      {error && <Alert variant="error">{error}</Alert>}
    </form>
  );
}
