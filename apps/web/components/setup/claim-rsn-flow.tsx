"use client";

/**
 * Shared RSN claim flow — the ONE implementation rendered by the site
 * (dashboard card, /register) and the Discord Activity (home/me cards).
 * Transport and navigation are injected via ports.ts; see the rules there.
 *
 * Mirrors the Discord /claim-rsn constraints: a player must already exist
 * (created by plugin submissions), a claimed account offers a ticket instead, and a successful claim can attach the player to the launch
 * guild's group (Activity) exactly like running the command in that server.
 */
import { useEffect, useRef, useState } from "react";
import { Alert, Button } from "@/components/ui";
import { getErrorMessage } from "@/lib/errors";
import { rich } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/groups";
import type { ClaimPreview, ClaimResult, ClaimRsnClient, SetupEnv } from "./ports";

const field =
  "border-osrs-bronze/40 bg-osrs-brown-dark/40 focus:border-osrs-gold w-full rounded border px-3 py-2 text-sm outline-none";

const PLUGIN_URL = "https://www.droptracker.io/runelite";
const WOM_GROUPS_URL = "https://wiseoldman.net/groups";

export function ClaimRsnFlow({
  client,
  env,
  guildId = null,
  onClaimed,
  compact = false,
}: {
  client: ClaimRsnClient;
  env: SetupEnv;
  /** Discord guild context (Activity launch guild) — the backend attaches the
   * claimed player to that guild's group, like /claim-rsn run in-server. */
  guildId?: string | null;
  onClaimed?: (result: ClaimResult) => void;
  /** Tighter spacing for inline cards (dashboard / activity panels). */
  compact?: boolean;
}) {
  const t = useT();
  const [rsn, setRsn] = useState("");
  const [preview, setPreview] = useState<ClaimPreview | null>(null);
  const [checking, setChecking] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [result, setResult] = useState<ClaimResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [disputing, setDisputing] = useState(false);
  const [ticketId, setTicketId] = useState<number | null>(null);
  // Drop stale debounced responses (the player-add-input sequence trick).
  const seq = useRef(0);

  useEffect(() => {
    const name = rsn.trim();
    setResult(null);
    setError(null);
    setTicketId(null);
    if (name.length < 1) {
      setPreview(null);
      setChecking(false);
      return;
    }
    const mySeq = ++seq.current;
    setChecking(true);
    const timer = setTimeout(async () => {
      try {
        const p = await client.preview(name, guildId ?? undefined);
        if (seq.current === mySeq) setPreview(p);
      } catch {
        // Preview is best-effort feedback; the claim itself still validates.
        if (seq.current === mySeq) setPreview(null);
      } finally {
        if (seq.current === mySeq) setChecking(false);
      }
    }, 400);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rsn, guildId]);

  const onClaim = async () => {
    const name = rsn.trim();
    if (!name || claiming) return;
    setClaiming(true);
    setError(null);
    try {
      const res = await client.claim({ rsn: name, guild_id: guildId ?? undefined });
      setResult(res);
      if (res.status === "claimed") {
        setPreview(null);
        onClaimed?.(res);
      }
    } catch (err) {
      setError(getErrorMessage(err, t("Couldn't claim that account. Please try again.")));
    } finally {
      setClaiming(false);
    }
  };

  const onDispute = async () => {
    setDisputing(true);
    setError(null);
    try {
      setTicketId(await client.dispute(rsn.trim()));
    } catch (err) {
      setError(getErrorMessage(err, t("Couldn't open a ticket. Please try again.")));
    } finally {
      setDisputing(false);
    }
  };

  // A completed claim replaces the form with the outcome.
  if (result?.status === "claimed") {
    return (
      <div className={compact ? "space-y-2" : "space-y-3"}>
        <Alert variant="success">
          <span>
            {rich(t, "<b>{name}</b> is now linked to your account.", {
              b: () => <strong>{result.player?.name}</strong>,
            })}
            {result.group ? (
              <>
                {" "}
                {rich(t, "You've also been added to <b>{group}</b>.", {
                  b: () => <strong>{result.group?.name}</strong>,
                })}
              </>
            ) : null}
          </span>
        </Alert>
      </div>
    );
  }

  const status = result?.status ?? preview?.status ?? null;
  const shownName = preview?.player?.name ?? rsn.trim();

  return (
    <div className={compact ? "space-y-2" : "space-y-3"}>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">{t("RuneScape name")}</span>
        <input
          value={rsn}
          onChange={(e) => setRsn(e.target.value)}
          placeholder={t("Exactly as it appears in-game")}
          maxLength={12}
          className={field}
        />
      </label>

      {checking && <p className="text-osrs-parchment-dark/60 text-xs">{t("Checking…")}</p>}

      {!checking && status === "not_found" && (
        <Alert variant="info">
          <span>
            {rich(
              t,
              "We haven't tracked <b>{rsn}</b> yet. Install the <a>DropTracker RuneLite plugin</a> and receive some loot in-game, then come back and claim it.",
              {
                b: () => <strong>{rsn.trim()}</strong>,
                a: (c) => (
                  <button
                    type="button"
                    className="text-osrs-gold-bright underline"
                    onClick={() => env.openLink(PLUGIN_URL)}
                  >
                    {c}
                  </button>
                ),
              },
            )}
          </span>
        </Alert>
      )}

      {!checking && status === "claimed_by_other" && ticketId === null && (
        <Alert variant="error">
          <span className="block">
            {rich(t, "<b>{name}</b> is already claimed by another Discord account.", {
              b: () => <strong>{shownName}</strong>,
            })}
          </span>
          <span className="mt-1 block text-xs">
            {t(
              "If it's yours, open a ticket. You'll type a short phrase in game and post a screenshot, and our staff will sort it out.",
            )}
          </span>
          <Button
            variant="secondary"
            size="sm"
            className="mt-2"
            disabled={disputing}
            onClick={onDispute}
          >
            {disputing ? t("Opening a ticket…") : t("This is my account")}
          </Button>
        </Alert>
      )}

      {ticketId !== null && (
        <Alert variant="success">
          <span>
            {rich(
              t,
              "Ticket #{id} is open. <a>See what to do next</a>",
              {
                a: (c) => (
                  <button
                    type="button"
                    className="text-osrs-gold-bright underline"
                    onClick={() => env.openLink(`https://www.droptracker.io/tickets/${ticketId}`)}
                  >
                    {c}
                  </button>
                ),
              },
              { id: ticketId },
            )}
          </span>
        </Alert>
      )}

      {/* Mirrors the Discord /claim-rsn "Already claimed" embed: re-claiming is
          what people try when their drops never reach the clan channel, and it
          is not what controls that — the clan's WOM roster is. */}
      {!checking && status === "already_yours" && (
        <Alert variant="info">
          <span>
            {rich(
              t,
              "<b>{name}</b> is already linked to your account, so claiming it again won't change anything. If your drops are tracked here but never post in your clan's Discord, that isn't what claiming controls. Clan channels post for the members of the clan's <a>Wise Old Man group</a>. Ask a clan leader to add <b>{name}</b> there. We re-sync every hour, so posting starts within an hour of them adding you.",
              {
                b: () => <strong>{shownName}</strong>,
                a: (c) => (
                  <button
                    type="button"
                    className="text-osrs-gold-bright underline"
                    onClick={() => env.openLink(WOM_GROUPS_URL)}
                  >
                    {c}
                  </button>
                ),
              },
            )}
          </span>
        </Alert>
      )}

      {!checking && status === "claimable" && preview && (
        <p className="text-osrs-green text-sm">
          {rich(t, "Found <b>{name}</b>. It's unclaimed and ready to link.", {
            b: () => <strong>{preview.player?.name}</strong>,
          })}
          {preview.group ? (
            <>
              {" "}
              {rich(t, "Claiming also joins you to <b>{group}</b>.", {
                b: () => <strong>{preview.group?.name}</strong>,
              })}
            </>
          ) : null}
        </p>
      )}

      {error && <Alert variant="error">{error}</Alert>}

      <Button
        variant="secondary"
        onClick={onClaim}
        disabled={claiming || checking || !rsn.trim() || (status !== null && status !== "claimable")}
      >
        {claiming ? t("Claiming…") : t("Claim this RSN")}
      </Button>
    </div>
  );
}
