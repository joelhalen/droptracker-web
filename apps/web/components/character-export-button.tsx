"use client";

/** Saves the character shown in the viewer as a PNG. See lib/character-export.ts. */
import { useState } from "react";

import type { Angle } from "@/lib/character-angle";
import { characterFileName, renderCharacterPng } from "@/lib/character-export";
import { useT } from "@/lib/i18n/areas/players";

/** The small buttons under the character on a profile. */
export const CHARACTER_BUTTON =
  "border-osrs-bronze/40 text-osrs-parchment-dark/70 hover:text-osrs-gold-bright hover:border-osrs-gold/50 rounded border px-2.5 py-1 text-xs transition-colors disabled:opacity-60";

export function CharacterExportButton({
  playerId,
  fingerprint,
  hasPet = false,
  playerName,
  getAngle,
  primary = false,
}: {
  playerId: number;
  fingerprint: string;
  hasPet?: boolean;
  /** Names the saved file. */
  playerName?: string | null;
  /** The angle to save from, read on click. Front on without it. */
  getAngle?: () => Angle;
  /** The main button of the 3D pop-up, rather than a small one under the viewer. */
  primary?: boolean;
}) {
  const t = useT();
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");

  async function save() {
    setState("busy");
    try {
      const base = `/api/models/${playerId}/${fingerprint}`;
      const blob = await renderCharacterPng(base, hasPet ? `${base}-pet` : null, getAngle?.());
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = characterFileName(playerName);
      a.click();
      // Not at once: some mobile browsers read the URL after click() returns.
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setState("idle");
    } catch {
      setState("failed");
    }
  }

  return (
    <div className="text-center">
      <button
        type="button"
        onClick={save}
        disabled={state === "busy"}
        title={t("Save this character as a PNG with a transparent background")}
        className={
          primary
            ? "bg-osrs-gold text-osrs-brown-dark hover:bg-osrs-gold-bright w-full rounded-lg px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-60"
            : CHARACTER_BUTTON
        }
      >
        {state === "busy" ? t("Saving image…") : t("Save image")}
      </button>
      {state === "failed" && (
        <p role="alert" className="text-osrs-parchment-dark/60 mt-1 text-xs">
          {t("Could not save the image. Try again.")}
        </p>
      )}
    </div>
  );
}
