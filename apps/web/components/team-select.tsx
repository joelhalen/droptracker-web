"use client";

/**
 * Team picker for a large field. A row of chips is fine for four teams, but a
 * free-for-all has one team per entrant (hundreds), and a wall of chips pushed
 * the board off the screen. A native <select> types ahead and scrolls on any
 * device, so it replaces the chips once the field passes LARGE_FIELD. The
 * viewer's own entry is offered first.
 */
import { useMemo } from "react";
import { useT } from "@/lib/i18n/areas/events";

type Ref = { id: number; name: string };

export function TeamSelect({
  teams,
  value,
  onChange,
  allLabel,
  viewerTeamId,
  label,
  className = "",
}: {
  teams: Ref[];
  value: number | null;
  onChange: (teamId: number | null) => void;
  /** Text of the "no filter" option; omit when a team must be chosen. */
  allLabel?: string;
  viewerTeamId?: number | null;
  /** Accessible name for the control. */
  label: string;
  className?: string;
}) {
  const t = useT();
  const sorted = useMemo(
    () =>
      [...teams].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" })),
    [teams],
  );
  const viewer = viewerTeamId != null ? teams.find((team) => team.id === viewerTeamId) : undefined;
  return (
    <select
      aria-label={label}
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
      className={`border-osrs-bronze/40 bg-osrs-brown-dark/60 text-osrs-parchment focus:border-osrs-gold max-w-full rounded border px-2 py-1 text-xs outline-none ${className}`}
    >
      {allLabel != null && <option value="">{allLabel}</option>}
      {viewer && <option value={viewer.id}>{t("{name} (you)", { name: viewer.name })}</option>}
      {sorted
        .filter((team) => team.id !== viewer?.id)
        .map((team) => (
          <option key={team.id} value={team.id}>
            {team.name}
          </option>
        ))}
    </select>
  );
}
