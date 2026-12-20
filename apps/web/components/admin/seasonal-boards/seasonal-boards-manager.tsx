"use client";

/**
 * /admin/seasonal-boards (web183a): the holiday lootboard schedule. Groups that
 * turn on "Seasonal boards" are drawn with a season's board while its window
 * runs, and get their own style back after. The backend decides it at draw
 * time (utils/seasonal_boards.py), so a change here shows on each board's next
 * redraw.
 */
import { useState, useTransition } from "react";
import type {
  LootboardSeason,
  LootboardSeasonPatch,
  LootboardSeasonStyle,
  LootboardSeasonsListing,
} from "@droptracker/api-types";
import { LOOTBOARD_SEASON_MAX_DAYS } from "@droptracker/api-types";
import { Alert, Badge, Button, Card, EmptyState, FileInput, Input, Select } from "@/components/ui";
import { getErrorMessage } from "@/lib/errors";
import {
  createSeason,
  deleteSeason,
  updateSeason,
  uploadSeasonArt,
} from "@/app/(site)/(admin)/admin/seasonal-boards/actions";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
// Server actions accept at most 3 MB (next.config.ts serverActions.bodySizeLimit).
const MAX_UPLOAD_BYTES = 3 * 1024 * 1024;

const monthName = (m: number): string => MONTHS[m - 1] ?? `Month ${m}`;

/** "19 Dec" (or "19 Dec 2027" outside the current year), from an ISO date. */
function shortDate(iso: string, thisYear: number): string {
  const [y = 0, m = 1, d = 1] = iso.split("-").map(Number);
  const base = `${d} ${monthName(m).slice(0, 3)}`;
  return y === thisYear ? base : `${base} ${y}`;
}

function toInt(v: string): number {
  return v.trim() === "" ? Number.NaN : Number(v);
}

function windowError(month: number, day: number, before: number, after: number): string | null {
  if (!Number.isInteger(day) || day < 1 || day > (DAYS_IN_MONTH[month - 1] ?? 31)) {
    return `${monthName(month)} has no day ${Number.isNaN(day) ? "" : day}`.trim() + ".";
  }
  for (const v of [before, after]) {
    if (!Number.isInteger(v) || v < 0 || v > LOOTBOARD_SEASON_MAX_DAYS) {
      return `Days before and after must be 0 to ${LOOTBOARD_SEASON_MAX_DAYS}.`;
    }
  }
  return null;
}

export function SeasonalBoardsManager({ initial }: { initial: LootboardSeasonsListing }) {
  const [data, setData] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const thisYear = Number(data.today.slice(0, 4));
  const showing = data.seasons.find((s) => s.id === data.showing_id);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-osrs-gold text-xl font-bold">Seasonal boards</h1>
        <p className="text-osrs-parchment-dark/70 mt-1 max-w-2xl text-sm">
          Holiday lootboards for groups that turn on Seasonal boards. Each board shows for a set
          number of days around its holiday, then groups get their own style back. Changes show on
          each board&apos;s next redraw.
        </p>
        <p className="text-osrs-parchment-dark/70 mt-2 text-sm">
          <span className="text-osrs-parchment">{data.opted_in_groups}</span> groups have Seasonal
          boards on.{" "}
          {showing ? (
            <>
              Showing today: <span className="text-osrs-gold">{showing.name}</span>.
            </>
          ) : (
            "No seasonal board is showing today."
          )}
        </p>
      </div>
      {error && <Alert variant="error">{error}</Alert>}

      {data.seasons.length === 0 ? (
        <EmptyState title="No seasonal boards" hint="Add one below." />
      ) : (
        data.seasons.map((s) => (
          <SeasonCard
            key={`${s.id}:${s.updated_at}`}
            season={s}
            styles={data.styles}
            thisYear={thisYear}
            showing={s.id === data.showing_id}
            onChange={setData}
            onError={setError}
          />
        ))
      )}

      <AddSeason styles={data.styles} onChange={setData} onError={setError} />
    </div>
  );
}

type Handlers = {
  onChange: (d: LootboardSeasonsListing) => void;
  onError: (msg: string | null) => void;
};

function SeasonCard({
  season,
  styles,
  thisYear,
  showing,
  onChange,
  onError,
}: {
  season: LootboardSeason;
  styles: LootboardSeasonStyle[];
  thisYear: number;
  showing: boolean;
} & Handlers) {
  const [pending, start] = useTransition();
  const [month, setMonth] = useState(season.month);
  const [day, setDay] = useState(String(season.day));
  const [before, setBefore] = useState(String(season.days_before));
  const [after, setAfter] = useState(String(season.days_after));
  const [styleId, setStyleId] = useState(season.style_id);

  const dirty =
    month !== season.month ||
    toInt(day) !== season.day ||
    toInt(before) !== season.days_before ||
    toInt(after) !== season.days_after ||
    styleId !== season.style_id;

  const run = (fn: () => Promise<LootboardSeasonsListing>) =>
    start(async () => {
      try {
        onChange(await fn());
        onError(null);
      } catch (err) {
        onError(getErrorMessage(err));
      }
    });

  const save = () => {
    const err = windowError(month, toInt(day), toInt(before), toInt(after));
    if (err) return onError(err);
    const patch: LootboardSeasonPatch = {
      month,
      day: toInt(day),
      days_before: toInt(before),
      days_after: toInt(after),
      style_id: styleId,
    };
    run(() => updateSeason(season.id, patch));
  };

  const remove = (deleteStyle: boolean) => {
    const ask = deleteStyle
      ? `Remove ${season.name} and delete its board art for good? Groups that picked this style keep it, so this is refused if any did.`
      : `Remove ${season.name}? Its board stays in the style picker.`;
    if (window.confirm(ask)) run(() => deleteSeason(season.id, deleteStyle));
  };

  const status = showing ? (
    <Badge variant="green">Showing now</Badge>
  ) : season.active ? (
    <Badge variant="gold">In its window, another board wins</Badge>
  ) : season.enabled ? (
    <Badge variant="neutral">Scheduled</Badge>
  ) : (
    <Badge variant="bronze">Off</Badge>
  );

  const preview = styles.find((st) => st.id === styleId)?.preview_url ?? season.preview_url;

  return (
    <Card
      header={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-osrs-gold font-semibold">{season.name}</span>
            {status}
            {!season.art_ok && <Badge variant="red">Art missing, not shown</Badge>}
          </div>
          <Button
            size="sm"
            variant={season.enabled ? "ghost" : "success"}
            disabled={pending}
            onClick={() => run(() => updateSeason(season.id, { enabled: !season.enabled }))}
          >
            {season.enabled ? "Turn off" : "Turn on"}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4 text-sm md:flex-row">
        {preview && (
          <img
            src={preview}
            alt={`${season.name} board`}
            width={268}
            height={198}
            className="border-osrs-gold/20 h-auto w-full max-w-[268px] rounded border"
          />
        )}
        <div className="min-w-0 flex-1 space-y-3">
          <p className="text-osrs-parchment-dark/80">
            {season.enabled ? "Shows" : "Would show"}{" "}
            <span className="text-osrs-parchment">
              {shortDate(season.window_start, thisYear)} to {shortDate(season.window_end, thisYear)}
            </span>{" "}
            (UTC).
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <label className="space-y-1">
              <span className="text-osrs-parchment-dark/60 block text-xs">Holiday</span>
              <div className="flex gap-2">
                <Input
                  value={day}
                  onChange={(e) => setDay(e.target.value)}
                  inputMode="numeric"
                  aria-label="Day"
                  className="w-16"
                />
                <Select
                  value={month}
                  onChange={(e) => setMonth(Number(e.target.value))}
                  aria-label="Month"
                  className="w-36"
                >
                  {MONTHS.map((m, i) => (
                    <option key={m} value={i + 1}>
                      {m}
                    </option>
                  ))}
                </Select>
              </div>
            </label>
            <label className="space-y-1">
              <span className="text-osrs-parchment-dark/60 block text-xs">Days before</span>
              <Input
                value={before}
                onChange={(e) => setBefore(e.target.value)}
                inputMode="numeric"
                className="w-20"
              />
            </label>
            <label className="space-y-1">
              <span className="text-osrs-parchment-dark/60 block text-xs">Days after</span>
              <Input
                value={after}
                onChange={(e) => setAfter(e.target.value)}
                inputMode="numeric"
                className="w-20"
              />
            </label>
            <label className="space-y-1">
              <span className="text-osrs-parchment-dark/60 block text-xs">Board</span>
              <StyleSelect styles={styles} value={styleId} onChange={setStyleId} />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" disabled={pending || !dirty} onClick={save}>
              Save
            </Button>
            <span className="ml-auto" />
            <Button size="sm" variant="link" disabled={pending} onClick={() => remove(false)}>
              Remove
            </Button>
            <Button size="sm" variant="link" disabled={pending} onClick={() => remove(true)}>
              Remove and delete art
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}

function StyleSelect({
  styles,
  value,
  onChange,
}: {
  styles: LootboardSeasonStyle[];
  value: number;
  onChange: (id: number) => void;
}) {
  const known = styles.some((s) => s.id === value);
  return (
    <Select value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-56">
      {!known && <option value={value}>Style #{value}</option>}
      {styles.map((s) => (
        <option key={s.id} value={s.id}>
          {s.name} (#{s.id})
        </option>
      ))}
    </Select>
  );
}

function AddSeason({ styles, onChange, onError }: { styles: LootboardSeasonStyle[] } & Handlers) {
  const [pending, start] = useTransition();
  const [name, setName] = useState("");
  const [month, setMonth] = useState(1);
  const [day, setDay] = useState("");
  const [before, setBefore] = useState("6");
  const [after, setAfter] = useState("6");
  const [source, setSource] = useState<"upload" | "existing">("upload");
  const [styleId, setStyleId] = useState(styles[0]?.id ?? 1);
  const [file, setFile] = useState<File | null>(null);
  const [formKey, setFormKey] = useState(0);

  const submit = () => {
    if (!name.trim()) return onError("Give the season a name.");
    const err = windowError(month, toInt(day), toInt(before), toInt(after));
    if (err) return onError(err);
    if (source === "upload") {
      if (!file) return onError("Choose the board art to upload.");
      if (file.size > MAX_UPLOAD_BYTES) return onError("Board art must be 3 MB or smaller.");
    }
    start(async () => {
      try {
        let sid = styleId;
        if (source === "upload" && file) {
          const form = new FormData();
          form.set("name", name.trim());
          form.set("file", file);
          sid = (await uploadSeasonArt(form)).id;
        }
        onChange(
          await createSeason({
            name: name.trim(),
            style_id: sid,
            month,
            day: toInt(day),
            days_before: toInt(before),
            days_after: toInt(after),
            enabled: true,
          }),
        );
        onError(null);
        setName("");
        setDay("");
        setBefore("6");
        setAfter("6");
        setFile(null);
        setFormKey((k) => k + 1);
      } catch (e) {
        onError(getErrorMessage(e));
      }
    });
  };

  return (
    <Card header={<span className="text-osrs-gold font-semibold">Add a seasonal board</span>}>
      <div key={formKey} className="space-y-3 text-sm">
        <div className="flex flex-wrap items-end gap-3">
          <label className="space-y-1">
            <span className="text-osrs-parchment-dark/60 block text-xs">Name</span>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={64}
              placeholder="Easter"
              className="w-48"
            />
          </label>
          <label className="space-y-1">
            <span className="text-osrs-parchment-dark/60 block text-xs">Holiday</span>
            <div className="flex gap-2">
              <Input
                value={day}
                onChange={(e) => setDay(e.target.value)}
                inputMode="numeric"
                placeholder="Day"
                aria-label="Day"
                className="w-16"
              />
              <Select
                value={month}
                onChange={(e) => setMonth(Number(e.target.value))}
                aria-label="Month"
                className="w-36"
              >
                {MONTHS.map((m, i) => (
                  <option key={m} value={i + 1}>
                    {m}
                  </option>
                ))}
              </Select>
            </div>
          </label>
          <label className="space-y-1">
            <span className="text-osrs-parchment-dark/60 block text-xs">Days before</span>
            <Input
              value={before}
              onChange={(e) => setBefore(e.target.value)}
              inputMode="numeric"
              className="w-20"
            />
          </label>
          <label className="space-y-1">
            <span className="text-osrs-parchment-dark/60 block text-xs">Days after</span>
            <Input
              value={after}
              onChange={(e) => setAfter(e.target.value)}
              inputMode="numeric"
              className="w-20"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2">
            <input
              type="radio"
              checked={source === "upload"}
              onChange={() => setSource("upload")}
            />
            Upload new art
          </label>
          <label className="flex items-center gap-2">
            <input
              type="radio"
              checked={source === "existing"}
              onChange={() => setSource("existing")}
            />
            Use an existing board
          </label>
        </div>

        {source === "upload" ? (
          <div className="space-y-1">
            <FileInput
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="max-w-md"
            />
            <p className="text-osrs-parchment-dark/60 text-xs">
              PNG, JPEG or WebP, up to 3 MB, at least 1074x795 and the same shape. It must use the
              standard board layout: 32 item boxes and 12 recent boxes in the usual places.
            </p>
          </div>
        ) : (
          <StyleSelect styles={styles} value={styleId} onChange={setStyleId} />
        )}

        <Button size="sm" disabled={pending} onClick={submit}>
          {pending ? "Adding..." : "Add seasonal board"}
        </Button>
      </div>
    </Card>
  );
}
