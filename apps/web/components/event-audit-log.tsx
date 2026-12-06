"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import type { AuditEntry, EventAudit } from "@/lib/api";
import {
  eventAuditLog,
  revokeEventCompletion,
} from "@/app/(site)/(admin)/groups/[id]/events/actions";
import { getErrorMessage, unwrapActionResult } from "@/lib/errors";
import { isRevocableCompletion } from "@/lib/events";
import { formatRelativeTime } from "@/lib/format";
import { Button } from "@/components/ui";
import { msg, rich, type Translator } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/events";

const field =
  "border-osrs-bronze/40 bg-osrs-brown-dark/40 focus:border-osrs-gold rounded border px-3 py-2 text-sm outline-none";

/** Filter buckets, in display order. Keys match the backend's `category`. */
const CATEGORIES: ReadonlyArray<readonly [string, string]> = [
  ["auto_credit", msg("Auto credits")],
  ["pending_submission", msg("Pending")],
  ["approval", msg("Approvals")],
  ["manual_award", msg("Manual awards")],
  ["revoke", msg("Revokes")],
  ["task", msg("Task edits")],
  ["settings", msg("Settings")],
  ["team", msg("Teams")],
  ["participant", msg("Participants")],
  ["signup", msg("Signups")],
  ["board", msg("Board")],
  ["prize", msg("Prize pot")],
  ["discord", msg("Discord")],
  ["clan_points", msg("Clan points")],
];

const CATEGORY_TINT: Record<string, string> = {
  auto_credit: "text-osrs-green",
  pending_submission: "text-osrs-gold",
  approval: "text-osrs-green",
  manual_award: "text-osrs-gold",
  revoke: "text-osrs-red",
  clan_points: "text-osrs-gold-bright",
};

function prettyValue(raw: string | null): string {
  if (raw == null) return "—";
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

const PAGE_SIZE = 50;

export function EventAuditLog({ groupId, eventId }: { groupId: number | null; eventId: number }) {
  const t = useT();
  const [cats, setCats] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const [actor, setActor] = useState("");
  const [player, setPlayer] = useState("");
  const [team, setTeam] = useState("");
  const [task, setTask] = useState("");
  const [hasProof, setHasProof] = useState(false);
  // datetime-local values (the viewer's local time); sent as unix seconds.
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);

  const [data, setData] = useState<EventAudit | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  // Revoke is point-affecting and irreversible from here, so it is a two-step:
  // the button arms the row (opening its proof + before/after), and the
  // confirm inside that panel is what actually calls the backend.
  const [arming, setArming] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [revoking, setRevoking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const num = (s: string) => {
    const n = Number(s);
    return s.trim() !== "" && Number.isInteger(n) && n > 0 ? n : undefined;
  };
  const unix = (s: string) => {
    const ms = s ? new Date(s).getTime() : NaN;
    return Number.isFinite(ms) ? Math.floor(ms / 1000) : undefined;
  };

  const load = useCallback(
    async (nextPage: number) => {
      setLoading(true);
      setError(null);
      try {
        const res = await eventAuditLog(groupId, eventId, {
          page: nextPage,
          limit: PAGE_SIZE,
          category: cats.size ? [...cats] : undefined,
          actorUserId: num(actor),
          playerId: num(player),
          teamId: num(team),
          taskId: num(task),
          hasProof: hasProof || undefined,
          from: unix(from),
          to: unix(to),
          q: q.trim() || undefined,
        });
        setData(res);
        setPage(nextPage);
      } catch (err) {
        setError(getErrorMessage(err));
      } finally {
        setLoading(false);
      }
    },
    [groupId, eventId, cats, actor, player, team, task, hasProof, from, to, q],
  );

  // Initial load + reload whenever a committed filter changes.
  useEffect(() => {
    void load(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId]);

  const toggleCat = (key: string) =>
    setCats((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const clearFilters = () => {
    setCats(new Set());
    setQ("");
    setActor("");
    setPlayer("");
    setTeam("");
    setTask("");
    setHasProof(false);
    setFrom("");
    setTo("");
  };

  /** Arm a row for revoke, opening its detail so the screenshot and the
   * before/after are in view before the admin commits. */
  const armRevoke = (entryId: string) => {
    setError(null);
    setNotice(null);
    setNote("");
    setArming(entryId);
    setExpanded(entryId);
  };

  const cancelRevoke = () => {
    setArming(null);
    setNote("");
  };

  /** Unwind the armed completion, then reload this page in place: every row
   * pointing at that completion re-reads as `revoked`, and the `event.revoke`
   * entry the backend just wrote shows up in the timeline. */
  const confirmRevoke = async (entry: AuditEntry) => {
    if (entry.completion_id == null) return;
    setRevoking(true);
    setError(null);
    try {
      const res = await revokeEventCompletion(groupId, eventId, {
        completion_id: entry.completion_id,
        note: note.trim() || undefined,
      });
      unwrapActionResult(res);
      setArming(null);
      setNote("");
      setNotice(t("Revoked completion #{id} — its points no longer count.", { id: entry.completion_id }));
      await load(page);
    } catch (err) {
      setError(getErrorMessage(err, t("Couldn't revoke that completion.")));
    } finally {
      setRevoking(false);
    }
  };

  const meta = data?.meta;
  const totalPages = meta ? Math.max(1, Math.ceil(meta.total / Math.max(1, meta.limit))) : 1;

  return (
    <div className="space-y-4">
      <p className="text-osrs-parchment-dark/60 text-sm">
        {rich(
          t,
          "Every point-affecting and administrative action inside this event — auto credits, pending submissions, approvals, manual awards, revokes, roster / team / board / prize / task / settings changes — in one filterable timeline. Anything still counting can be undone here with <b>Revoke</b>: the credit is unwound and the team’s points come back off.",
          { b: (c) => <span className="text-osrs-parchment-dark">{c}</span> },
        )}
      </p>

      {/* Category chips */}
      <div className="flex flex-wrap gap-1.5">
        {CATEGORIES.map(([key, label]) => {
          const on = cats.has(key);
          return (
            <button
              key={key}
              type="button"
              onClick={() => toggleCat(key)}
              className={`rounded-full border px-3 py-1 text-xs transition ${
                on
                  ? "border-osrs-gold bg-osrs-gold/20 text-osrs-gold"
                  : "border-osrs-bronze/40 text-osrs-parchment-dark/70 hover:bg-osrs-bronze/10"
              }`}
            >
              {t(label)}
            </button>
          );
        })}
      </div>

      {/* Field filters */}
      <div className="flex flex-wrap items-end gap-2">
        <label className="block">
          <span className="text-osrs-parchment-dark/60 mb-1 block text-xs">{t("Search")}</span>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && load(1)}
            placeholder={t("player, task, note…")}
            className={`${field} w-52`}
          />
        </label>
        <label className="block">
          <span className="text-osrs-parchment-dark/60 mb-1 block text-xs">{t("Actor user ID")}</span>
          <input value={actor} onChange={(e) => setActor(e.target.value)} className={`${field} w-28`} />
        </label>
        <label className="block">
          <span className="text-osrs-parchment-dark/60 mb-1 block text-xs">{t("Player ID")}</span>
          <input value={player} onChange={(e) => setPlayer(e.target.value)} className={`${field} w-24`} />
        </label>
        <label className="block">
          <span className="text-osrs-parchment-dark/60 mb-1 block text-xs">{t("Team ID")}</span>
          <input value={team} onChange={(e) => setTeam(e.target.value)} className={`${field} w-20`} />
        </label>
        <label className="block">
          <span className="text-osrs-parchment-dark/60 mb-1 block text-xs">{t("Task ID")}</span>
          <input value={task} onChange={(e) => setTask(e.target.value)} className={`${field} w-20`} />
        </label>
        <label className="block">
          <span className="text-osrs-parchment-dark/60 mb-1 block text-xs">{t("From")}</span>
          <input
            type="datetime-local"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className={`${field} w-48`}
          />
        </label>
        <label className="block">
          <span className="text-osrs-parchment-dark/60 mb-1 block text-xs">{t("To")}</span>
          <input
            type="datetime-local"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className={`${field} w-48`}
          />
        </label>
        <label className="flex items-center gap-2 py-2 text-sm">
          <input type="checkbox" checked={hasProof} onChange={(e) => setHasProof(e.target.checked)} />
          <span className="text-osrs-parchment-dark/80">{t("Has screenshot")}</span>
        </label>
        <Button variant="secondary" onClick={() => load(1)}>
          {t("Apply")}
        </Button>
        <button
          type="button"
          onClick={() => {
            clearFilters();
            // reload with cleared filters on the next tick after state settles
            setTimeout(() => load(1), 0);
          }}
          className="border-osrs-bronze/50 hover:bg-osrs-bronze/30 rounded border px-3 py-2 text-sm"
        >
          {t("Clear")}
        </button>
      </div>

      {error && <div className="text-osrs-red text-sm">{error}</div>}
      {notice && <div className="text-osrs-green text-sm">{notice}</div>}
      {meta?.capped && (
        <div className="text-osrs-gold/80 text-xs">
          {t(
            "This event has more history than one window shows — set a From/To date, or narrow by player or team, to reach older rows.",
          )}
        </div>
      )}

      {loading && !data ? (
        <div className="text-osrs-parchment-dark/60 p-6 text-center text-sm">{t("Loading…")}</div>
      ) : data && data.entries.length === 0 ? (
        <div className="border-osrs-bronze/20 text-osrs-parchment-dark/60 rounded border p-6 text-center text-sm">
          {t("No matching audit entries.")}
        </div>
      ) : (
        <div className="border-osrs-bronze/20 overflow-x-auto rounded border">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead className="bg-osrs-brown-dark/60 text-osrs-parchment-dark/70">
              <tr>
                <th className="whitespace-nowrap px-3 py-2 font-medium">{t("When")}</th>
                <th className="whitespace-nowrap px-3 py-2 font-medium">{t("Type")}</th>
                <th className="px-3 py-2 font-medium">{t("What happened")}</th>
                <th className="whitespace-nowrap px-3 py-2 font-medium">{t("Actor")}</th>
                <th className="whitespace-nowrap px-3 py-2 font-medium">{t("Proof")}</th>
                <th className="whitespace-nowrap px-3 py-2 font-medium">{t("Counts?")}</th>
              </tr>
            </thead>
            <tbody className="divide-osrs-bronze/15 divide-y">
              {data?.entries.map((entry) => (
                <AuditRow
                  key={entry.id}
                  entry={entry}
                  expanded={expanded === entry.id}
                  arming={arming === entry.id}
                  revoking={revoking}
                  note={note}
                  onNoteChange={setNote}
                  onArmRevoke={() => armRevoke(entry.id)}
                  onCancelRevoke={cancelRevoke}
                  onConfirmRevoke={() => confirmRevoke(entry)}
                  onToggle={() => {
                    const next = expanded === entry.id ? null : entry.id;
                    setExpanded(next);
                    if (next === null) cancelRevoke();
                  }}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {meta && data && data.entries.length > 0 && (
        <div className="text-osrs-parchment-dark/60 flex items-center justify-between text-sm">
          <span>
            {t("Page {page} of {pages} · {total} total", { page: meta.page, pages: totalPages, total: meta.total })}
          </span>
          <div className="flex gap-2">
            <button
              disabled={page <= 1 || loading}
              onClick={() => load(page - 1)}
              className="border-osrs-bronze/50 hover:bg-osrs-bronze/30 rounded border px-3 py-1 disabled:opacity-40"
            >
              {t("Prev")}
            </button>
            <button
              disabled={page >= totalPages || loading}
              onClick={() => load(page + 1)}
              className="border-osrs-bronze/50 hover:bg-osrs-bronze/30 rounded border px-3 py-1 disabled:opacity-40"
            >
              {t("Next")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function actorLabel(actor: AuditEntry["actor"], t: Translator): string {
  if (!actor) return t("system");
  return actor.username || actor.discord_id || `#${actor.user_id}`;
}

function AuditRow({
  entry,
  expanded,
  arming,
  revoking,
  note,
  onNoteChange,
  onArmRevoke,
  onCancelRevoke,
  onConfirmRevoke,
  onToggle,
}: {
  entry: AuditEntry;
  expanded: boolean;
  arming: boolean;
  revoking: boolean;
  note: string;
  onNoteChange: (v: string) => void;
  onArmRevoke: () => void;
  onCancelRevoke: () => void;
  onConfirmRevoke: () => void;
  onToggle: () => void;
}) {
  const t = useT();
  const revocable = isRevocableCompletion(entry);
  // A revocable row must open even with no screenshot and no before/after —
  // the confirm step lives in that panel.
  const hasDetail = Boolean(entry.before || entry.after || entry.proof_url) || revocable;
  const tint = CATEGORY_TINT[entry.category] ?? "text-osrs-parchment-dark/80";
  return (
    <Fragment>
      <tr
        onClick={hasDetail ? onToggle : undefined}
        className={hasDetail ? "hover:bg-osrs-bronze/10 cursor-pointer" : ""}
      >
        <td className="text-osrs-parchment-dark/70 whitespace-nowrap px-3 py-2 tabular-nums">
          {formatRelativeTime(entry.created_at ?? 0, t)}
        </td>
        <td className={`whitespace-nowrap px-3 py-2 text-xs font-medium ${tint}`}>
          {entry.category.replace(/_/g, " ")}
        </td>
        <td className="px-3 py-2">{entry.summary}</td>
        <td className="whitespace-nowrap px-3 py-2">{actorLabel(entry.actor, t)}</td>
        <td className="px-3 py-2">
          {entry.proof_url ? (
            <a
              href={entry.proof_url}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="text-osrs-gold hover:underline"
            >
              {t("view")}
            </a>
          ) : (
            <span className="text-osrs-parchment-dark/30">—</span>
          )}
        </td>
        <td className="whitespace-nowrap px-3 py-2">
          {revocable ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onArmRevoke();
              }}
              title={t("Take this credit back: the task's progress is re-folded from the remaining entries and the team's points come off.")}
              className="text-osrs-red hover:bg-osrs-red/10 rounded px-2 py-1 text-xs disabled:opacity-50"
              disabled={revoking}
            >
              {t("Revoke")}
            </button>
          ) : entry.completion_id != null && entry.status ? (
            <span className="text-osrs-parchment-dark/40 text-xs">{entry.status}</span>
          ) : (
            <span className="text-osrs-parchment-dark/30">—</span>
          )}
        </td>
      </tr>
      {expanded && hasDetail && (
        <tr className="bg-osrs-brown-dark/40">
          <td colSpan={6} className="px-3 py-3">
            {arming && (
              <div className="border-osrs-red/40 bg-osrs-red/5 mb-3 rounded border p-3">
                <p className="text-osrs-parchment-dark/80 mb-2 text-sm">
                  {t(
                    "Revoke this completion? Its progress is re-folded from the entries that survive, the team’s points come off if the task no longer completes, any bingo cells it filled are cleared, and the live board is corrected. The player’s drop itself is untouched.",
                  )}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={note}
                    onChange={(e) => onNoteChange(e.target.value)}
                    onClick={(e) => e.stopPropagation()}
                    placeholder={t("Reason (optional — kept on the audit trail)")}
                    maxLength={255}
                    className={`${field} min-w-0 flex-1`}
                  />
                  <button
                    type="button"
                    disabled={revoking}
                    onClick={(e) => {
                      e.stopPropagation();
                      onConfirmRevoke();
                    }}
                    className="bg-osrs-red/80 text-osrs-parchment hover:bg-osrs-red rounded px-3 py-2 text-sm font-medium disabled:opacity-50"
                  >
                    {revoking ? t("Revoking…") : t("Revoke completion")}
                  </button>
                  <button
                    type="button"
                    disabled={revoking}
                    onClick={(e) => {
                      e.stopPropagation();
                      onCancelRevoke();
                    }}
                    className="border-osrs-bronze/50 hover:bg-osrs-bronze/30 rounded border px-3 py-2 text-sm disabled:opacity-50"
                  >
                    {t("Cancel")}
                  </button>
                </div>
              </div>
            )}
            {entry.proof_url && (
              <img
                src={entry.proof_url}
                alt={t("submission screenshot")}
                className="border-osrs-bronze/30 mb-3 max-h-64 rounded border"
              />
            )}
            {(entry.before || entry.after) && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <div className="text-osrs-parchment-dark/50 mb-1 text-xs uppercase">{t("Before")}</div>
                  <pre className="bg-osrs-brown-dark/80 border-osrs-bronze/20 max-h-48 overflow-auto rounded border p-2 text-xs">
                    {prettyValue(entry.before)}
                  </pre>
                </div>
                <div>
                  <div className="text-osrs-parchment-dark/50 mb-1 text-xs uppercase">{t("After")}</div>
                  <pre className="bg-osrs-brown-dark/80 border-osrs-bronze/20 max-h-48 overflow-auto rounded border p-2 text-xs">
                    {prettyValue(entry.after)}
                  </pre>
                </div>
              </div>
            )}
          </td>
        </tr>
      )}
    </Fragment>
  );
}
