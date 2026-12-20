import type { Metadata } from "next";
import Link from "next/link";
import type { ProductAnalyticsReport } from "@droptracker/api-types";
import { Alert, Card, EmptyState } from "@/components/ui";
import { api } from "@/lib/api";
import { requireSuperadmin } from "@/lib/auth";

export const metadata: Metadata = { title: "Product analytics" };
export const dynamic = "force-dynamic";

const RANGES = [7, 30, 90, 180];

export default async function AdminAnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string }>;
}) {
  await requireSuperadmin("/admin/analytics");
  const raw = Number((await searchParams).days);
  const days = RANGES.includes(raw) ? raw : 30;
  const report = await api.adminAnalytics(days);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-osrs-gold text-xl font-bold">Product analytics</h1>
          <p className="text-osrs-parchment-dark/70 mt-1 max-w-2xl text-sm">
            How groups sign up, which pages and features get used, and how many new clans are still
            active week by week. Website numbers only count visitors the{" "}
            <Link href="/admin/flags" className="text-osrs-gold underline">
              product_analytics_beacon
            </Link>{" "}
            flag is on for.
          </p>
        </div>
        <nav className="flex gap-2 text-sm">
          {RANGES.map((d) => (
            <Link
              key={d}
              href={`/admin/analytics?days=${d}`}
              className={
                d === days ? "text-osrs-gold font-semibold" : "text-osrs-parchment-dark/70"
              }
            >
              {d}d
            </Link>
          ))}
        </nav>
      </div>

      <QueueNote report={report} />
      <SignupPaths report={report} />
      <Retention report={report} />
      <div className="grid gap-6 lg:grid-cols-2">
        <TopList title="Pages" rows={report.top.page_view} empty="No page views recorded yet." />
        <TopList
          title="Features"
          rows={report.top.feature_use}
          empty="No feature use recorded yet."
        />
      </div>
      <Daily report={report} />
    </div>
  );
}

function QueueNote({ report }: { report: ProductAnalyticsReport }) {
  const dropped = Object.entries(report.queue.dropped);
  return (
    <p className="text-osrs-parchment-dark/60 text-xs">
      {report.tracking_since
        ? `Group activity tracked since ${report.tracking_since.slice(0, 10)}. `
        : "Group activity tracking has not started yet. "}
      {report.queue.queued !== null && `${report.queue.queued} events waiting to be saved. `}
      {dropped.length > 0 && `Rejected: ${dropped.map(([k, v]) => `${k} ${v}`).join(", ")}.`}
    </p>
  );
}

function SignupPaths({ report }: { report: ProductAnalyticsReport }) {
  const months = [...new Set(report.created_via.map((r) => r.month))];
  const vias = [...new Set(report.created_via.map((r) => r.via))].sort();
  const cell = (m: string, v: string) =>
    report.created_via.find((r) => r.month === m && r.via === v)?.groups ?? 0;
  return (
    <Card header={<h2 className="font-semibold">New groups by sign-up path</h2>}>
      {months.length === 0 ? (
        <EmptyState title="No groups created in the last year" />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-osrs-parchment-dark/60 text-left">
              <tr>
                <th className="py-1 pr-4 font-normal">Month</th>
                {vias.map((v) => (
                  <th key={v} className="py-1 pr-4 text-right font-normal">
                    {v}
                  </th>
                ))}
                <th className="py-1 text-right font-normal">Total</th>
              </tr>
            </thead>
            <tbody>
              {months.map((m) => (
                <tr key={m} className="border-osrs-gold/10 border-t">
                  <td className="py-1 pr-4">{m}</td>
                  {vias.map((v) => (
                    <td key={v} className="py-1 pr-4 text-right tabular-nums">
                      {cell(m, v) || ""}
                    </td>
                  ))}
                  <td className="py-1 text-right font-semibold tabular-nums">
                    {vias.reduce((n, v) => n + cell(m, v), 0)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-osrs-parchment-dark/50 mt-2 text-xs">
            &quot;unknown&quot; is groups made before the sign-up path was recorded (late October
            2026).
          </p>
        </div>
      )}
    </Card>
  );
}

function Retention({ report }: { report: ProductAnalyticsReport }) {
  const weeks = report.retention[0]?.retained.length ?? 0;
  return (
    <Card header={<h2 className="font-semibold">Clans still active, by signup month</h2>}>
      {report.retention.length === 0 ? (
        <EmptyState
          title="Not enough data yet"
          hint="A clan counts as active in a week when it records at least one drop. This fills in as weeks pass."
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-osrs-parchment-dark/60 text-left">
              <tr>
                <th className="py-1 pr-4 font-normal">Signed up</th>
                <th className="py-1 pr-4 text-right font-normal">Clans</th>
                {Array.from({ length: weeks }, (_, w) => (
                  <th key={w} className="py-1 pr-2 text-right font-normal">
                    Wk {w + 1}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report.retention.map((c) => (
                <tr key={c.cohort} className="border-osrs-gold/10 border-t">
                  <td className="py-1 pr-4">{c.cohort}</td>
                  <td className="py-1 pr-4 text-right tabular-nums">{c.groups}</td>
                  {c.retained.map((share, w) => (
                    <td
                      key={w}
                      className="py-1 pr-2 text-right tabular-nums"
                      style={
                        share === null
                          ? undefined
                          : { backgroundColor: `rgba(212,175,55,${share * 0.45})` }
                      }
                    >
                      {share === null ? "" : `${Math.round(share * 100)}%`}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function TopList({
  title,
  rows,
  empty,
}: {
  title: string;
  rows: ProductAnalyticsReport["top"]["page_view"];
  empty: string;
}) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <Card header={<h2 className="font-semibold">{title}</h2>}>
      {rows.length === 0 ? (
        <EmptyState title={empty} />
      ) : (
        <ul className="space-y-1 text-sm">
          {rows.map((r) => (
            <li key={r.key} className="relative flex justify-between gap-3 px-2 py-0.5">
              <span
                className="bg-osrs-gold/15 absolute inset-y-0 left-0 rounded"
                style={{ width: `${(r.count / max) * 100}%` }}
                aria-hidden
              />
              <span className="relative truncate">{r.key}</span>
              <span className="text-osrs-parchment-dark/70 relative tabular-nums">
                {r.count} · {r.people} people
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Daily({ report }: { report: ProductAnalyticsReport }) {
  const names = [...new Set(report.daily.map((r) => r.name))].sort();
  const days = [...new Set(report.daily.map((r) => r.day))].sort().reverse();
  const count = (d: string, n: string) =>
    report.daily.find((r) => r.day === d && r.name === n)?.count ?? 0;
  return (
    <Card header={<h2 className="font-semibold">Events per day</h2>}>
      {days.length === 0 ? (
        <Alert variant="info">Nothing recorded in this range.</Alert>
      ) : (
        <div className="max-h-96 overflow-auto">
          <table className="w-full text-sm">
            <thead className="text-osrs-parchment-dark/60 text-left">
              <tr>
                <th className="py-1 pr-4 font-normal">Day</th>
                {names.map((n) => (
                  <th key={n} className="py-1 pr-4 text-right font-normal">
                    {n}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {days.map((d) => (
                <tr key={d} className="border-osrs-gold/10 border-t">
                  <td className="py-1 pr-4">{d}</td>
                  {names.map((n) => (
                    <td key={n} className="py-1 pr-4 text-right tabular-nums">
                      {count(d, n) || ""}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
