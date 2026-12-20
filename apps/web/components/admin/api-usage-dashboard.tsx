import Link from "next/link";
import type { Route } from "next";
import type { ApiFailure, ApiUsageWindow } from "@droptracker/api-types";
import { Alert, Card } from "@/components/ui";
import { UsageColumnChart, type ColumnPoint } from "@/components/admin/usage-column-chart";
import {
  USAGE_HOURS,
  compact,
  duration,
  errorRate,
  hoursLabel,
  ownerHref,
  ownerLabel,
  pct,
  rankCounts,
  requestLine,
  statusTone,
  utcStamp,
} from "@/lib/api-usage-format";

/**
 * Platform view of the Data API (v2): what it costs us as a whole, who is
 * spending it (by owner, so a clan's several keys are one line), where
 * (endpoints, sections), and what is failing. Read-only; acting on a key is
 * done from its detail page or the key list below.
 */

const TONE: Record<ReturnType<typeof statusTone>, string> = {
  ok: "text-osrs-parchment",
  limited: "text-amber-300",
  client: "text-amber-200",
  server: "text-red-300",
};

export function seriesPoints(
  points: ApiUsageWindow["series"],
  stamp: "hour" | "minute",
): ColumnPoint[] {
  return points.map((p) => ({
    t: (stamp === "hour" ? p.hour : p.minute) ?? 0,
    value: p.requests,
    details: [
      ["cost units", compact(p.cost)],
      ["errors", p.errors.toLocaleString("en-US")],
      ["rate-limited", p.limited.toLocaleString("en-US")],
    ],
  }));
}

export function UsageWindowPicker({ hours, basePath }: { hours: number; basePath: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-osrs-parchment-dark/70">Window</span>
      {USAGE_HOURS.map((h) => (
        <Link
          key={h}
          href={`${basePath}?hours=${h}` as Route}
          aria-current={h === hours ? "page" : undefined}
          className={
            h === hours
              ? "bg-osrs-bronze/50 rounded px-2 py-0.5 font-semibold"
              : "rounded border border-white/15 px-2 py-0.5 hover:bg-white/10"
          }
        >
          {hoursLabel(h)}
        </Link>
      ))}
      <span className="text-osrs-parchment-dark/50 text-xs">All times UTC.</span>
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <Card>
      <div className="text-osrs-parchment-dark/60 text-xs">{label}</div>
      <div className="text-osrs-gold text-xl font-semibold tabular-nums">{value}</div>
      {note && <div className="text-osrs-parchment-dark/50 text-xs">{note}</div>}
    </Card>
  );
}

function CountTable({
  title,
  rows,
  empty,
  render,
}: {
  title: string;
  rows: [string, number][];
  empty: string;
  render?: (name: string) => React.ReactNode;
}) {
  return (
    <Card>
      <h3 className="text-osrs-parchment mb-2 text-sm font-semibold">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-osrs-parchment-dark/60 text-xs">{empty}</p>
      ) : (
        <table className="w-full text-xs">
          <tbody className="tabular-nums">
            {rows.map(([name, count]) => (
              <tr key={name} className="border-t border-white/5 first:border-0">
                <td className="py-1 pr-3">{render ? render(name) : <code>{name}</code>}</td>
                <td className="py-1 text-right">{count.toLocaleString("en-US")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

export function StatusCodes({ codes }: { codes: Record<string, number> }) {
  return (
    <CountTable
      title="Status codes"
      rows={rankCounts(codes)}
      empty="No status codes recorded yet in this window."
      render={(code) => <span className={TONE[statusTone(code)]}>{code}</span>}
    />
  );
}

export function FailuresTable({
  failures,
  showKey = true,
}: {
  failures: ApiFailure[];
  showKey?: boolean;
}) {
  if (failures.length === 0) {
    return <p className="text-osrs-parchment-dark/60 text-sm">No failed requests recorded (kept 8 days).</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead className="text-osrs-parchment-dark/60 text-left">
          <tr>
            <th className="py-1 pr-3 font-normal">Time</th>
            {showKey && <th className="py-1 pr-3 font-normal">Key</th>}
            <th className="py-1 pr-3 font-normal">Status</th>
            <th className="py-1 pr-3 font-normal">Request</th>
            <th className="py-1 pr-3 font-normal">Error</th>
            <th className="py-1 pr-3 text-right font-normal">Time taken</th>
            <th className="py-1 font-normal">User agent</th>
          </tr>
        </thead>
        <tbody>
          {failures.map((f, i) => (
            <tr key={`${f.ts}-${i}`} className="border-t border-white/5 align-top">
              <td className="py-1 pr-3 whitespace-nowrap">{utcStamp(f.ts)}</td>
              {showKey && (
                <td className="py-1 pr-3 whitespace-nowrap">
                  {f.key_id != null ? (
                    <Link href={`/admin/api-keys/${f.key_id}` as Route} className="hover:text-osrs-gold-bright underline">
                      #{f.key_id}
                    </Link>
                  ) : (
                    <span className="text-osrs-parchment-dark/60">no key</span>
                  )}
                  {f.label && <span className="text-osrs-parchment-dark/60"> {f.label}</span>}
                  {!f.authenticated && (
                    <span className="ml-1 text-red-300">
                      {f.auth_reason ? `(${f.auth_reason})` : "(unauthenticated)"}
                    </span>
                  )}
                </td>
              )}
              <td className={`py-1 pr-3 tabular-nums ${TONE[statusTone(f.status)]}`}>{f.status}</td>
              <td className="py-1 pr-3">
                <code className="break-all">{requestLine(f)}</code>
              </td>
              <td className="py-1 pr-3">
                {f.error && <code>{f.error}</code>}
                {f.detail && <div className="text-osrs-parchment-dark/70">{f.detail}</div>}
              </td>
              <td className="py-1 pr-3 text-right tabular-nums">{duration(f.ms)}</td>
              <td className="text-osrs-parchment-dark/70 py-1 break-all">{f.user_agent ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ApiUsageDashboard({
  usage,
  failures,
}: {
  usage: ApiUsageWindow;
  failures: ApiFailure[];
}) {
  if (!usage.available) {
    return (
      <Alert variant="info">
        Usage metering is unavailable (Redis unreachable). Keys still work — only these counters
        are missing, so an empty table here does not mean nobody is calling.
      </Alert>
    );
  }
  const t = usage.totals ?? {};
  const requests = t.requests ?? 0;
  const unauthTotal = Object.values(usage.unauthenticated ?? {}).reduce((a, b) => a + b, 0);
  const endpoints = Object.entries(usage.endpoint_stats ?? {});
  const stillCalling = usage.unauthenticated_keys.filter((k) => k.state !== "active");

  return (
    <section className="space-y-6">
      <div>
        <h2 className="text-osrs-gold mb-1 text-lg font-semibold">
          Platform impact — last {hoursLabel(usage.hours)}
        </h2>
        <p className="text-osrs-parchment-dark/70 mb-3 text-sm">
          Server time is wall time the Data API spent answering, excluding long-polls (relay
          messages wait up to 25&nbsp;s by design and would swamp it). Cost units are the budget
          the limits are charged in.
        </p>
        <div className="grid gap-3 sm:grid-cols-4">
          <Stat label="Requests" value={compact(requests)} />
          <Stat label="Cost units" value={compact(t.cost)} />
          <Stat
            label="Server time"
            value={duration(t.duration_ms)}
            note={`avg ${duration(t.avg_ms)} per request`}
          />
          <Stat label="Error rate" value={errorRate(t.errors ?? 0, requests)} note={`${compact(t.errors)} 4xx/5xx`} />
          <Stat label="Rate-limited (429)" value={compact(t.limited)} />
          <Stat label="Slow (≥1 s)" value={compact(t.slow)} />
          <Stat
            label="Unauthenticated failures"
            value={compact(unauthTotal)}
            note={usage.unauthenticated?.nokey ? `${compact(usage.unauthenticated.nokey)} with no key` : undefined}
          />
          <Stat label="Long-poll time held" value={duration(t.held_ms)} />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <UsageColumnChart
            title={`Requests per hour, last ${hoursLabel(usage.hours)}`}
            points={seriesPoints(usage.series, "hour")}
            granularity="hour"
            valueLabel="requests"
          />
        </Card>
        <Card>
          <UsageColumnChart
            title="Requests per minute, last hour"
            points={seriesPoints(usage.minutes, "minute")}
            granularity="minute"
            valueLabel="requests"
          />
        </Card>
      </div>

      {stillCalling.length > 0 && (
        <Alert variant="error">
          Keys that are no longer active are still calling:{" "}
          {stillCalling.map((k, i) => (
            <span key={k.key_id}>
              {i > 0 && ", "}
              <Link href={`/admin/api-keys/${k.key_id}` as Route} className="underline">
                #{k.key_id}
                {k.label ? ` ${k.label}` : ""}
              </Link>{" "}
              ({k.state}, {k.count.toLocaleString("en-US")} calls)
            </span>
          ))}
          .
        </Alert>
      )}

      <div>
        <h2 className="text-osrs-gold mb-1 text-lg font-semibold">By owner</h2>
        <p className="text-osrs-parchment-dark/70 mb-3 text-sm">
          A group&apos;s (or user&apos;s) keys summed, so a consumer spreading load over several
          keys shows as one line. Shares are of everything metered in the window.
        </p>
        {usage.owners.length === 0 ? (
          <Card>
            <p className="text-osrs-parchment-dark/70 text-sm">No metered traffic in this window.</p>
          </Card>
        ) : (
          <Card>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="text-osrs-parchment-dark/60 text-left">
                  <tr>
                    <th className="py-1 pr-3 font-normal">Owner</th>
                    <th className="py-1 pr-3 font-normal">Keys</th>
                    <th className="py-1 pr-3 text-right font-normal">Requests</th>
                    <th className="py-1 pr-3 text-right font-normal">Cost</th>
                    <th className="py-1 pr-3 text-right font-normal">Cost share</th>
                    <th className="py-1 pr-3 text-right font-normal">Time share</th>
                    <th className="py-1 pr-3 text-right font-normal">Avg</th>
                    <th className="py-1 pr-3 text-right font-normal">Errors</th>
                    <th className="py-1 pr-3 text-right font-normal">429s</th>
                    <th className="py-1 font-normal">Top endpoints</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {usage.owners.map((o) => {
                    const href = ownerHref(o.owner_type, o.owner_id);
                    const name = ownerLabel(o.owner_type, o.owner_id, o.owner_name);
                    return (
                      <tr key={`${o.owner_type}-${o.owner_id}`} className="border-t border-white/5 align-top">
                        <td className="py-1 pr-3">
                          {href ? (
                            <Link href={href as Route} className="hover:text-osrs-gold-bright underline">
                              {name}
                            </Link>
                          ) : (
                            name
                          )}
                          <span className="text-osrs-parchment-dark/50 ml-1">{o.owner_type}</span>
                        </td>
                        <td className="py-1 pr-3">
                          {o.key_ids.map((id, i) => (
                            <span key={id}>
                              {i > 0 && " "}
                              <Link href={`/admin/api-keys/${id}` as Route} className="hover:text-osrs-gold-bright underline">
                                #{id}
                              </Link>
                            </span>
                          ))}
                        </td>
                        <td className="py-1 pr-3 text-right">{compact(o.requests)}</td>
                        <td className="py-1 pr-3 text-right">{compact(o.cost)}</td>
                        <td className="py-1 pr-3 text-right">{pct(o.cost_share)}</td>
                        <td className="py-1 pr-3 text-right">{pct(o.time_share)}</td>
                        <td className="py-1 pr-3 text-right">{duration(o.avg_ms)}</td>
                        <td className={`py-1 pr-3 text-right ${o.errors ? "text-amber-200" : ""}`}>
                          {compact(o.errors)}
                        </td>
                        <td className={`py-1 pr-3 text-right ${o.limited ? "text-amber-300" : ""}`}>
                          {compact(o.limited)}
                        </td>
                        <td className="py-1">
                          {rankCounts(o.endpoints, 3).map(([name, n], i) => (
                            <span key={name}>
                              {i > 0 && ", "}
                              <code>{name}</code> {compact(n)}
                            </span>
                          ))}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <h3 className="text-osrs-parchment mb-2 text-sm font-semibold">Endpoints</h3>
          {endpoints.length === 0 ? (
            <p className="text-osrs-parchment-dark/60 text-xs">No traffic in this window.</p>
          ) : (
            <table className="w-full text-xs">
              <thead className="text-osrs-parchment-dark/60 text-left">
                <tr>
                  <th className="py-1 pr-3 font-normal">Endpoint</th>
                  <th className="py-1 pr-3 text-right font-normal">Requests</th>
                  <th className="py-1 pr-3 text-right font-normal">Cost</th>
                  <th className="py-1 text-right font-normal">Avg</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {endpoints.map(([name, stat]) => (
                  <tr key={name} className="border-t border-white/5">
                    <td className="py-1 pr-3">
                      <code>{name}</code>
                    </td>
                    <td className="py-1 pr-3 text-right">{compact(stat.requests)}</td>
                    <td className="py-1 pr-3 text-right">{compact(stat.cost)}</td>
                    <td className="py-1 text-right">{duration(stat.avg_ms)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
        <div className="space-y-4">
          <StatusCodes codes={usage.codes} />
          <CountTable
            title="Sections asked for (?include=)"
            rows={rankCounts(usage.sections)}
            empty="No section data recorded yet in this window."
          />
        </div>
      </div>

      <div>
        <h2 className="text-osrs-gold mb-1 text-lg font-semibold">Recent failed requests</h2>
        <p className="text-osrs-parchment-dark/70 mb-3 text-sm">
          Newest first, every key. Refused tokens are listed under the key id they claimed, so a
          revoked key that keeps calling is visible. No tokens or IP addresses are stored.
        </p>
        <Card>
          <FailuresTable failures={failures} />
        </Card>
      </div>
    </section>
  );
}
