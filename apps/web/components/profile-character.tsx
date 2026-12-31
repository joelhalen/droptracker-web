"use client";

/** The character on a profile, with the buttons to open them in 3D and to save them. */
import { useState } from "react";

import { CharacterDialog } from "@/components/character-dialog";
import { CHARACTER_BUTTON, CharacterExportButton } from "@/components/character-export-button";
import { CharacterViewer } from "@/components/character-viewer";
import { useT } from "@/lib/i18n/areas/players";

export type ProfileCharacterProps = {
  playerId: number;
  fingerprint: string;
  hasPet: boolean;
  /** Titles the pop-up and names the saved file. */
  playerName?: string | null;
};

export function ProfileCharacter(props: ProfileCharacterProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const { playerId, fingerprint, hasPet } = props;

  return (
    <>
      <div className="relative">
        {/* The canvas hangs over the sides for a big weapon (character-model.tsx),
            so it must not take clicks meant for what is beside it. */}
        <div className="pointer-events-none">
          <CharacterViewer playerId={playerId} fingerprint={fingerprint} hasPet={hasPet} paused={open} />
        </div>
        {/* A shortcut for the button below, which is the one keyboards and
            screen readers get. */}
        <button
          type="button"
          tabIndex={-1}
          aria-hidden
          title={t("View in 3D")}
          onClick={() => setOpen(true)}
          className="absolute inset-0 cursor-pointer"
        />
      </div>
      <div className="mt-2 flex flex-wrap items-start justify-center gap-1.5">
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          title={t("Turn this character and save them from any angle")}
          className={CHARACTER_BUTTON}
        >
          {t("View in 3D")}
        </button>
        <CharacterExportButton {...props} />
      </div>
      {open && <CharacterDialog {...props} onClose={() => setOpen(false)} />}
    </>
  );
}
