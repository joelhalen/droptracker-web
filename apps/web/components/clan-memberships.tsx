"use client";

/**
 * Leave a clan for good, per linked account (ticket #571).
 *
 * A clan's member list comes from its Wise Old Man group, so a player who has
 * left a clan whose WOM group still lists them used to be re-added every sync.
 * Leaving here records an opt-out the sync respects (db/group_opt_outs.py on
 * the backend); "Rejoin" clears it, and the next roster sync adds the account
 * back if the clan still lists it.
 */
import { useState, useTransition } from "react";
import type { MyGroupMemberships } from "@droptracker/api-types";
import { getErrorMessage } from "@/lib/errors";
import { Alert, Button } from "@/components/ui";
import { rich } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/account";
import { setGroupOptOut } from "@/app/(site)/(dashboard)/settings/actions";

type Key = `${number}:${number}`;

export function ClanMemberships({ initial }: { initial: MyGroupMemberships }) {
  const t = useT();
  const [state, setState] = useState(initial);
  const [confirming, setConfirming] = useState<Key | null>(null);
  const [busy, setBusy] = useState<Key | null>(null);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const players = state.players.filter((p) => p.groups.length > 0 || p.opted_out.length > 0);
  if (players.length === 0) return null;

  const change = (playerId: number, groupId: number, leave: boolean) => {
    const key: Key = `${playerId}:${groupId}`;
    setError(null);
    setBusy(key);
    startTransition(async () => {
      try {
        setState(await setGroupOptOut(playerId, groupId, leave));
        setConfirming(null);
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't save your choice. Please try again.")));
      } finally {
        setBusy(null);
      }
    });
  };

  return (
    <section className="max-w-xl">
      <h2 className="heading-rule text-osrs-gold mb-3 pb-1 text-lg font-semibold">{t("Clans")}</h2>
      <p className="text-osrs-parchment-dark/70 mb-4 text-sm">
        {t(
          "Clans add members from their Wise Old Man group. If you've left a clan that still lists you, leave it here: your drops stop posting there, and its member sync won't add you back.",
        )}
      </p>

      <div className="space-y-5">
        {players.map((p) => (
          <div key={p.id}>
            {players.length > 1 && (
              <h3 className="text-osrs-parchment mb-2 text-sm font-semibold">{p.name}</h3>
            )}
            <ul className="divide-osrs-bronze/20 border-osrs-bronze/30 divide-y rounded border">
              {p.groups.map((g) => {
                const key: Key = `${p.id}:${g.id}`;
                return (
                  <li key={`in-${g.id}`} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                    <span className="text-osrs-parchment min-w-0 flex-1 truncate">{g.name}</span>
                    {confirming === key ? (
                      <>
                        <span className="text-osrs-parchment-dark/80 w-full sm:w-auto">
                          {rich(
                            t,
                            "Leave <strong>{group}</strong> with {player}?",
                            { strong: (c) => <strong className="text-osrs-parchment">{c}</strong> },
                            { group: g.name, player: p.name },
                          )}
                        </span>
                        <Button
                          size="xs"
                          variant="danger"
                          disabled={pending}
                          onClick={() => change(p.id, g.id, true)}
                        >
                          {busy === key ? t("Leaving…") : t("Leave")}
                        </Button>
                        <Button size="xs" variant="ghost" disabled={pending} onClick={() => setConfirming(null)}>
                          {t("Cancel")}
                        </Button>
                      </>
                    ) : (
                      <Button size="xs" variant="ghost" disabled={pending} onClick={() => setConfirming(key)}>
                        {t("Leave")}
                      </Button>
                    )}
                  </li>
                );
              })}
              {p.opted_out.map((g) => {
                const key: Key = `${p.id}:${g.id}`;
                return (
                  <li key={`out-${g.id}`} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                    <span className="text-osrs-parchment-dark/60 min-w-0 flex-1 truncate">
                      {g.name} <span className="text-xs">· {t("left")}</span>
                    </span>
                    <Button size="xs" variant="gold-subtle" disabled={pending} onClick={() => change(p.id, g.id, false)}>
                      {busy === key ? t("Saving…") : t("Rejoin")}
                    </Button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
      {state.players.some((p) => p.opted_out.length > 0) && (
        <p className="text-osrs-parchment-dark/60 mt-3 text-xs">
          {t("Rejoining doesn't add you straight away: the clan's next member sync does, if its Wise Old Man group still lists you.")}
        </p>
      )}
      {error && (
        <Alert variant="error" className="mt-3">
          {error}
        </Alert>
      )}
    </section>
  );
}
