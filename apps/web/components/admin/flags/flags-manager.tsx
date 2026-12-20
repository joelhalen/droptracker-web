"use client";

/**
 * /admin/flags: how far each feature flag is rolled out. Flags are declared in
 * code (services/feature_flags.py); this page only moves them along:
 * staff first, then named groups or people, then a share of users, then
 * everyone. A change reaches every server within about 30 seconds.
 */
import { useState, useTransition } from "react";
import type { AdminFeatureFlag, FeatureFlagPatch } from "@droptracker/api-types";
import { Alert, Badge, Button, Card, EmptyState, Input, Select, ToggleChip } from "@/components/ui";
import { getErrorMessage } from "@/lib/errors";
import { formatRelativeTime } from "@/lib/format";
import {
  addFlagTarget,
  removeFlagTarget,
  updateFlag,
} from "@/app/(site)/(admin)/admin/flags/actions";

const STEPS = [0, 1, 5, 10, 25, 50, 100];

function summary(f: AdminFeatureFlag): string {
  if (f.enabled) return "On for everyone";
  const parts: string[] = [];
  if (f.staff) parts.push("staff");
  if (f.targets.length) parts.push(`${f.targets.length} named`);
  if (f.rollout_percent) parts.push(`${f.rollout_percent}% of users`);
  if (!parts.length) return f.default ? "On (code default)" : "Off";
  return `On for ${parts.join(", ")}`;
}

export function FlagsManager({ initial }: { initial: AdminFeatureFlag[] }) {
  const [flags, setFlags] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  const replace = (f: AdminFeatureFlag) =>
    setFlags((list) => list.map((x) => (x.key === f.key ? f : x)));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-osrs-gold text-xl font-bold">Feature flags</h1>
        <p className="text-osrs-parchment-dark/70 mt-1 max-w-2xl text-sm">
          Roll a feature out in steps: staff, then chosen groups or people, then a share of users,
          then everyone. Raising the share keeps the people who already have it. Changes reach every
          server within about 30 seconds. New flags are added in code.
        </p>
      </div>
      {error && <Alert variant="error">{error}</Alert>}
      {flags.length === 0 ? (
        <EmptyState
          title="No flags declared"
          hint="Flags are declared in services/feature_flags.py."
        />
      ) : (
        flags.map((f) => <FlagCard key={f.key} flag={f} onChange={replace} onError={setError} />)
      )}
    </div>
  );
}

function FlagCard({
  flag,
  onChange,
  onError,
}: {
  flag: AdminFeatureFlag;
  onChange: (f: AdminFeatureFlag) => void;
  onError: (msg: string | null) => void;
}) {
  const [pending, start] = useTransition();
  const [type, setType] = useState<"group" | "user">("group");
  const [id, setId] = useState("");
  const [note, setNote] = useState("");

  const run = (fn: () => Promise<AdminFeatureFlag>) =>
    start(async () => {
      try {
        onChange(await fn());
        onError(null);
      } catch (err) {
        onError(getErrorMessage(err));
      }
    });
  const patch = (p: FeatureFlagPatch) => run(() => updateFlag(flag.key, p));
  const add = () => {
    const n = Number(id);
    if (!Number.isInteger(n) || id.trim() === "") {
      onError("Enter a numeric id.");
      return;
    }
    run(async () => {
      const out = await addFlagTarget(flag.key, { type, id: n, note: note.trim() || undefined });
      setId("");
      setNote("");
      return out;
    });
  };

  return (
    <Card
      header={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <code className="text-osrs-gold text-sm">{flag.key}</code>
            {!flag.client && <Badge variant="bronze">server only</Badge>}
          </div>
          <Badge variant={flag.enabled ? "green" : summary(flag) === "Off" ? "bronze" : "sky"}>
            {summary(flag)}
          </Badge>
        </div>
      }
    >
      <div className="space-y-4 text-sm">
        <p className="text-osrs-parchment-dark/80">{flag.description}</p>

        <div className="flex flex-wrap items-center gap-2">
          <ToggleChip
            active={flag.staff}
            disabled={pending}
            onClick={() => patch({ staff: !flag.staff })}
          >
            Staff
          </ToggleChip>
          <span className="text-osrs-parchment-dark/60 ml-2">Share of users:</span>
          {STEPS.map((p) => (
            <ToggleChip
              key={p}
              active={flag.rollout_percent === p}
              disabled={pending}
              onClick={() => patch({ rollout_percent: p })}
            >
              {p}%
            </ToggleChip>
          ))}
          <span className="ml-auto" />
          <Button
            size="sm"
            variant={flag.enabled ? "secondary" : "primary"}
            disabled={pending}
            onClick={() => {
              if (flag.enabled || window.confirm(`Turn ${flag.key} on for everyone?`)) {
                patch({ enabled: !flag.enabled });
              }
            }}
          >
            {flag.enabled ? "Turn off for everyone" : "On for everyone"}
          </Button>
        </div>

        <div>
          <div className="text-osrs-parchment-dark/60 mb-2">Always on for:</div>
          {flag.targets.length === 0 ? (
            <p className="text-osrs-parchment-dark/50">Nobody named yet.</p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {flag.targets.map((t) => (
                <li
                  key={`${t.type}:${t.id}`}
                  className="border-osrs-gold/20 flex items-center gap-2 rounded border px-2 py-1"
                >
                  <span>
                    {t.type === "group" ? "Group" : "User"} {t.label ?? `#${t.id}`}
                    {t.label && <span className="text-osrs-parchment-dark/50"> #{t.id}</span>}
                    {t.note && <span className="text-osrs-parchment-dark/50"> ({t.note})</span>}
                  </span>
                  <button
                    type="button"
                    aria-label="Remove"
                    disabled={pending}
                    className="text-osrs-parchment-dark/60 hover:text-red-400"
                    onClick={() => run(() => removeFlagTarget(flag.key, t.type, t.id))}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Select
              value={type}
              onChange={(e) => setType(e.target.value as "group" | "user")}
              className="w-28"
            >
              <option value="group">Group</option>
              <option value="user">User</option>
            </Select>
            <Input
              value={id}
              onChange={(e) => setId(e.target.value)}
              placeholder={type === "group" ? "Group id" : "User id"}
              inputMode="numeric"
              className="w-32"
            />
            <Input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Note (optional)"
              maxLength={120}
              className="w-56"
            />
            <Button size="sm" variant="secondary" disabled={pending} onClick={add}>
              Add
            </Button>
          </div>
        </div>

        {flag.updated_at && (
          <p className="text-osrs-parchment-dark/50 text-xs">
            Last changed {formatRelativeTime(Math.floor(Date.parse(flag.updated_at) / 1000))}
          </p>
        )}
      </div>
    </Card>
  );
}
