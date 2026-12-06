import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GROUP_DIAGNOSTICS_RANGES } from "@droptracker/api-types";
import { api } from "@/lib/api";
import { requireGroupAdminPage } from "@/lib/auth";
import { entityPath } from "@/lib/slug";
import { formatGp, formatRelativeTime } from "@/lib/format";
import { trendLabel } from "@/lib/diagnostics";
import { Card, EmptyState, StatTile } from "@/components/ui";
import { ActivityChart, ActivityHeatmap } from "@/components/group-diagnostics";
import { rich, type Translator } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Diagnostics") };
}

type Params = Promise<{ id: string }>;
type SearchParams = Promise<{ days?: string }>;

const DEFAULT_RANGE = 30;

function resolveRange(raw: string | undefined): number {
  const n = Number(raw);
  return (GROUP_DIAGNOSTICS_RANGES as readonly number[]).includes(n) ? n : DEFAULT_RANGE;
}

export default async function GroupDiagnosticsPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  const [{ id }, { days }] = await Promise.all([params, searchParams]);
  const groupId = Number(id);
  await requireGroupAdminPage(groupId); // web64a: event managers only reach Events
  if (!Number.isFinite(groupId)) notFound();
  const t = await getT();

  const range = resolveRange(days);
  const diag = await api.diagnostics(groupId, range);

  const totals = diag.totals;
  const prev = diag.previous_totals;
  const coverage = diag.coverage;
  // A staggered deploy can leave this page talking to a Web API that predates
  // the richer payload; every added field defaults, so the panel degrades to
  // the heartbeat rather than throwing.
  const hasActivity = diag.daily.length > 0;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1">
          {GROUP_DIAGNOSTICS_RANGES.map((n) => (
            <Link
              key={n}
              href={`/groups/${groupId}/diagnostics?days=${n}` as Route}
              scroll={false}
              className={`rounded px-3 py-1 text-sm transition-colors ${
                n === range
                  ? "bg-osrs-gold/20 text-osrs-gold-bright"
                  : "text-osrs-parchment-dark/60 hover:text-osrs-parchment"
              }`}
            >
              {t.plural(n, "{count} day", "{count} days")}
            </Link>
          ))}
        </div>
        {diag.generated_ts != null && (
          <span className="text-osrs-parchment-dark/40 text-xs">
            {t("Updated {time} · cached for 2 minutes", { time: formatRelativeTime(diag.generated_ts, t) })}
          </span>
        )}
      </div>

      {/* Not <Alert>: it renders a <p>, and a list inside a paragraph is
          invalid markup that React re-parents during hydration. */}
      {diag.warnings.length > 0 && (
        <div
          role="status"
          className="border-osrs-red/40 bg-osrs-red/10 text-osrs-red rounded border px-3 py-2"
        >
          <ul className="list-inside list-disc space-y-1 text-sm">
            {diag.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {diag.channel_problems.length > 0 && (
        <div
          role="status"
          className="border-osrs-red/40 bg-osrs-red/10 rounded border px-4 py-3 text-sm"
        >
          <p className="text-osrs-red font-semibold">{t("Some boards have stopped updating")}</p>
          <ul className="text-osrs-parchment mt-2 space-y-2">
            {diag.channel_problems.map((p) => (
              <li key={p.feature}>
                {rich(t, "<label>{feature}</label> lives in the thread <thread>“{thread}”</thread>, which Discord archived.", {
                  label: (c) => <span className="font-medium">{c}</span>,
                  thread: (c) => <span className="font-medium">{c}</span>,
                }, { feature: p.label, thread: p.thread_name || t("unnamed") })}{" "}
                {p.locked
                  ? rich(
                      t,
                      "The thread is also locked, and only members with the <strong>Manage Threads</strong> permission can reopen a locked thread. Give the DropTracker bot Manage Threads in that channel, or unlock the thread.",
                      { strong: (c) => <strong>{c}</strong> },
                    )
                  : rich(
                      t,
                      "The bot isn't allowed to reopen it. Give the DropTracker bot <strong>Send Messages in Threads</strong> in that channel.",
                      { strong: (c) => <strong>{c}</strong> },
                    )}{" "}
                <span className="text-osrs-parchment-dark/60 text-xs">
                  {t("Checked {time}.", { time: formatRelativeTime(p.checked_at, t) })}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-osrs-parchment-dark/70 mt-2 text-xs">
            {t(
              "Discord archives a thread after a few days without new messages, and the bot editing its board doesn't count. The bot reopens archived threads by itself when it's allowed to, so once this is fixed you won't need to do it again.",
            )}
          </p>
        </div>
      )}

      {/* ---- Pipeline heartbeat ------------------------------------------ */}
      <section>
        <h2 className="heading-rule text-osrs-gold mb-4 pb-1 text-lg font-semibold">
          {t("Pipeline")}
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatTile
            label={t("Intake")}
            value={
              <span className={diag.intake_healthy ? "text-osrs-green" : "text-osrs-red"}>
                {diag.intake_healthy ? t("Healthy") : t("Silent")}
              </span>
            }
            hint={diag.intake_healthy ? t("tracked a drop in the last 24h") : t("nothing in 24h")}
          />
          <StatTile
            label={t("Last tracked")}
            value={formatRelativeTime(diag.last_submission_ts, t)}
            hint={t("any member, any submission")}
          />
          <StatTile
            label={t("Last Discord post")}
            value={formatRelativeTime(diag.last_announcement_ts, t)}
            hint={t("announcement sent to your server")}
          />
          <StatTile
            label={t("Members synced")}
            value={formatRelativeTime(diag.members_synced_ts, t)}
            hint={t("WiseOldMan roster reconcile")}
          />
        </div>
      </section>

      {/* ---- Volume ------------------------------------------------------ */}
      {hasActivity && totals && (
        <section>
          <h2 className="heading-rule text-osrs-gold mb-4 pb-1 text-lg font-semibold">
            {t("Activity — last {days} days", { days: range })}
          </h2>
          <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatTile
              label={t("Drops tracked")}
              value={totals.drops.toLocaleString()}
              hint={trendLabel(totals.drops, prev?.drops, t) ?? undefined}
            />
            <StatTile
              label={t("Loot tracked")}
              value={formatGp(totals.gp)}
              hint={trendLabel(totals.gp, prev?.gp, t) ?? undefined}
            />
            <StatTile
              label={t("Active players")}
              value={totals.active_players.toLocaleString()}
              hint={trendLabel(totals.active_players, prev?.active_players, t) ?? undefined}
            />
            <StatTile
              label={t("Discord posts")}
              value={totals.announcements.toLocaleString()}
              hint={t("drops that cleared your announce threshold")}
            />
          </div>
          <Card>
            <ActivityChart daily={diag.daily} />
          </Card>
        </section>
      )}

      {/* ---- Coverage ---------------------------------------------------- */}
      {coverage && coverage.roster > 0 && (
        <section>
          <h2 className="heading-rule text-osrs-gold mb-4 pb-1 text-lg font-semibold">
            {t("Plugin coverage")}
          </h2>
          <Card>
            <CoverageBar
              roster={coverage.roster}
              active7d={coverage.active_7d}
              active30d={coverage.active_30d}
              trackedEver={coverage.tracked_ever}
              t={t}
            />
            <p className="text-osrs-parchment-dark/60 mt-4 text-xs">
              {coverage.tracked_ever < coverage.roster
                ? t(
                    "{tracked} of {roster} members on the roster have ever sent us a drop — the other {other} have either never installed the plugin or never configured their group token.",
                    {
                      tracked: coverage.tracked_ever.toLocaleString(),
                      roster: coverage.roster.toLocaleString(),
                      other: (coverage.roster - coverage.tracked_ever).toLocaleString(),
                    },
                  )
                : t("{tracked} of {roster} members on the roster have ever sent us a drop.", {
                    tracked: coverage.tracked_ever.toLocaleString(),
                    roster: coverage.roster.toLocaleString(),
                  })}
              {coverage.hidden > 0 && (
                <>
                  {" "}
                  {t.plural(
                    coverage.hidden,
                    "{count} member has opted out of public display, so they are counted here but never named.",
                    "{count} members have opted out of public display, so they are counted here but never named.",
                    { count: coverage.hidden.toLocaleString() },
                  )}
                </>
              )}
              {coverage.ignored > 0 && (
                <>
                  {" "}
                  {t.plural(
                    coverage.ignored,
                    "{count} member is on this group's ignore list.",
                    "{count} members are on this group's ignore list.",
                    { count: coverage.ignored.toLocaleString() },
                  )}
                </>
              )}
            </p>
          </Card>
        </section>
      )}

      {/* ---- When the clan plays ----------------------------------------- */}
      {diag.hour_matrix.length > 0 && (
        <section>
          <h2 className="heading-rule text-osrs-gold mb-4 pb-1 text-lg font-semibold">
            {t("When your clan plays")}
          </h2>
          <Card>
            <ActivityHeatmap matrix={diag.hour_matrix} />
            <p className="text-osrs-parchment-dark/50 mt-4 text-xs">
              {t(
                "Drops tracked per weekday and hour across the last {days} days. Useful for picking a time to schedule events, mass drops, or clan meetings.",
                { days: range },
              )}
            </p>
          </Card>
        </section>
      )}

      {/* ---- What is being submitted ------------------------------------- */}
      {diag.kinds.length > 0 && (
        <section>
          <h2 className="heading-rule text-osrs-gold mb-4 pb-1 text-lg font-semibold">
            {t("Submission types — last {days} days", { days: range })}
          </h2>
          <Card padding="p-0">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-osrs-bronze/20 text-osrs-parchment-dark/60 border-b text-left text-xs uppercase">
                  <th className="px-4 py-2 font-medium">{t("Type")}</th>
                  <th className="px-4 py-2 text-right font-medium">{t("Count")}</th>
                  <th className="px-4 py-2 text-right font-medium">{t("Last seen")}</th>
                </tr>
              </thead>
              <tbody className="divide-osrs-bronze/10 divide-y">
                {diag.kinds.map((k) => (
                  <tr key={k.key} className={k.count === 0 ? "text-osrs-parchment-dark/40" : ""}>
                    <td className="px-4 py-2">{k.label}</td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {k.count.toLocaleString()}
                    </td>
                    <td className="text-osrs-parchment-dark/60 px-4 py-2 text-right">
                      {k.last_ts ? formatRelativeTime(k.last_ts, t) : t("never")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </section>
      )}

      {/* ---- Who and where ----------------------------------------------- */}
      {(diag.top_players.length > 0 || diag.top_npcs.length > 0) && (
        <section className="grid gap-6 lg:grid-cols-2">
          <div>
            <h2 className="heading-rule text-osrs-gold mb-4 pb-1 text-lg font-semibold">
              {t("Top contributors")}
            </h2>
            {diag.top_players.length === 0 ? (
              <EmptyState title={t("Nobody tracked in this window")} />
            ) : (
              <Card padding="p-2">
                <RankedList
                  rows={diag.top_players.map((p) => ({
                    key: p.player_id,
                    href: entityPath("players", p.player_id, p.player_name),
                    name: p.player_name,
                    value: formatGp(p.gp),
                    sub: t.plural(p.drops, "{count} drop", "{count} drops", { count: p.drops.toLocaleString() }),
                  }))}
                />
              </Card>
            )}
          </div>
          <div>
            <h2 className="heading-rule text-osrs-gold mb-4 pb-1 text-lg font-semibold">
              {t("Top sources")}
            </h2>
            {diag.top_npcs.length === 0 ? (
              <EmptyState title={t("No tracked sources in this window")} />
            ) : (
              <Card padding="p-2">
                <RankedList
                  rows={diag.top_npcs.map((n) => ({
                    key: n.npc_id,
                    href: entityPath("npcs", n.npc_id, n.npc_name),
                    name: n.npc_name,
                    value: formatGp(n.gp),
                    sub: t.plural(n.drops, "{count} drop", "{count} drops", { count: n.drops.toLocaleString() }),
                  }))}
                />
              </Card>
            )}
          </div>
        </section>
      )}

      {!hasActivity && !diag.oversized && (
        <EmptyState
          title={t("No activity data yet")}
          hint={t(
            "Once members install the plugin and submit, this page fills in with daily volume, coverage and play-time charts.",
          )}
        />
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */

function CoverageBar({
  roster,
  active7d,
  active30d,
  trackedEver,
  t,
}: {
  roster: number;
  active7d: number;
  active30d: number;
  trackedEver: number;
  t: Translator;
}) {
  // Nested, not stacked: each band is a subset of the one behind it (everyone
  // active this week was also active this month), so stacking would triple-count
  // the same people and overflow the roster.
  const pct = (n: number) => `${Math.min(100, (n / Math.max(1, roster)) * 100)}%`;
  const bands = [
    { label: t("Ever tracked"), n: trackedEver, className: "bg-osrs-bronze/60" },
    { label: t("Active 30d"), n: active30d, className: "bg-osrs-gold/70" },
    { label: t("Active 7d"), n: active7d, className: "bg-osrs-gold-bright" },
  ];
  return (
    <div>
      <div className="bg-osrs-surface-2 relative h-6 w-full overflow-hidden rounded">
        {bands.map((b) => (
          <div
            key={b.label}
            className={`absolute inset-y-0 left-0 ${b.className}`}
            style={{ width: pct(b.n) }}
          />
        ))}
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <Legend label={t("Roster")} value={roster} swatch="bg-osrs-surface-2" />
        {bands
          .slice()
          .reverse()
          .map((b) => (
            <Legend key={b.label} label={b.label} value={b.n} swatch={b.className} />
          ))}
      </dl>
    </div>
  );
}

function Legend({ label, value, swatch }: { label: string; value: number; swatch: string }) {
  return (
    <div>
      <dt className="text-osrs-parchment-dark/60 flex items-center gap-1.5 text-xs">
        <span className={`inline-block size-2.5 rounded-sm ${swatch}`} aria-hidden />
        {label}
      </dt>
      <dd className="text-osrs-gold-bright mt-0.5 font-semibold tabular-nums">
        {value.toLocaleString()}
      </dd>
    </div>
  );
}

function RankedList({
  rows,
}: {
  rows: { key: number; href: Route; name: string; value: string; sub: string }[];
}) {
  return (
    <ol className="divide-osrs-bronze/10 divide-y">
      {rows.map((r, i) => (
        <li key={r.key} className="flex items-center gap-3 px-2 py-2">
          <span className="text-osrs-parchment-dark/40 w-4 shrink-0 text-right text-xs tabular-nums">
            {i + 1}
          </span>
          <Link
            href={r.href}
            className="hover:text-osrs-gold-bright min-w-0 flex-1 truncate text-sm font-medium transition-colors"
          >
            {r.name}
          </Link>
          <span className="shrink-0 text-right">
            <span className="text-osrs-gold-bright block text-sm font-semibold tabular-nums">
              {r.value}
            </span>
            <span className="text-osrs-parchment-dark/50 block text-[11px]">{r.sub}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
