"use client";

/** The player's clips as a grid of previews, with filters. Watching happens on
 *  each clip's own page, which loads the 3D viewer; nothing heavy loads here. */
import { useState } from "react";
import type { ClipLibrary as Library } from "@droptracker/api-types";
import { ClipCard } from "@/components/clips/clip-card";
import { DeleteClipButton } from "@/components/clips/delete-clip-button";
import { ClipSetup } from "@/components/clips/clip-setup";
import { Button, EmptyState, ToggleChip } from "@/components/ui";
import { useT } from "@/lib/i18n/areas/account";
import { clipKinds, clipTitle, filterClips, type ClipFilter } from "@/lib/player-clips";

const PAGE = 24;

export function ClipLibrary({ initial, account }: { initial: Library; account: number | null }) {
  const t = useT();
  const [clips, setClips] = useState(initial.clips);
  const [shown, setShown] = useState(PAGE);
  // Only accounts that have clips are worth a button.
  const accounts = initial.accounts.filter((a) => clips.some((c) => c.player_id === a.player_id));
  const [filter, setFilter] = useState<ClipFilter>({
    account: accounts.some((a) => a.player_id === account) ? account : null,
    kind: null,
  });
  const names = new Map(initial.accounts.map((a) => [a.player_id, a.player_name]));

  if (clips.length === 0) return <ClipSetup linked />;

  const ofAccount = filterClips(clips, { ...filter, kind: null });
  const kinds = clipKinds(ofAccount);
  const matching = filterClips(clips, filter);
  const choose = (change: Partial<ClipFilter>) => {
    setFilter((f) => ({ ...f, ...change }));
    setShown(PAGE);
  };

  return (
    <div className="space-y-5">
      <div className="space-y-2.5">
        {accounts.length > 1 && (
          <div role="group" aria-label={t("Account")} className="flex flex-wrap gap-2">
            <ToggleChip
              shape="tab"
              active={filter.account === null}
              onClick={() => choose({ account: null, kind: null })}
            >
              {t("All accounts")}
            </ToggleChip>
            {accounts.map((a) => (
              <ToggleChip
                key={a.player_id}
                shape="tab"
                active={filter.account === a.player_id}
                onClick={() => choose({ account: a.player_id, kind: null })}
              >
                {a.player_name}
              </ToggleChip>
            ))}
          </div>
        )}
        {kinds.length > 1 && (
          <div role="group" aria-label={t("What the clip shows")} className="flex flex-wrap gap-2">
            <ToggleChip active={filter.kind === null} onClick={() => choose({ kind: null })}>
              {t("All")} ({ofAccount.length})
            </ToggleChip>
            {kinds.map((k) => (
              <ToggleChip
                key={k.type}
                active={filter.kind === k.type}
                onClick={() => choose({ kind: k.type })}
              >
                {t(k.label)} ({k.count})
              </ToggleChip>
            ))}
          </div>
        )}
      </div>

      {matching.length === 0 ? (
        <EmptyState
          title={t("No clips like this")}
          action={
            <Button
              size="sm"
              variant="ghost"
              onClick={() => choose({ account: null, kind: null })}
            >
              {t("Show all clips")}
            </Button>
          }
        />
      ) : (
        <ul className="grid gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {matching.slice(0, shown).map((c) => (
            <ClipCard
              key={c.id}
              clip={c}
              account={accounts.length > 1 ? names.get(c.player_id) : undefined}
            >
              {c.can_delete && (
                <DeleteClipButton
                  clipId={c.id}
                  title={clipTitle(c) ?? t("Recorded clip")}
                  onDeleted={() => setClips((all) => all.filter((x) => x.id !== c.id))}
                />
              )}
            </ClipCard>
          ))}
        </ul>
      )}
      {matching.length > shown && (
        <div className="text-center">
          <Button variant="ghost" onClick={() => setShown((n) => n + PAGE)}>
            {t("Show more")}
          </Button>
        </div>
      )}
      <p className="text-osrs-parchment-dark/60 text-xs">
        {t(
          "For each account we keep the newest {automatic} automatic clips and up to {custom} you made yourself.",
          { automatic: initial.automatic_max, custom: initial.custom_max },
        )}
      </p>
    </div>
  );
}
