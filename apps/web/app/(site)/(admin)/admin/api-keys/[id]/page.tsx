import type { Metadata } from "next";
import Link from "next/link";
import type { Route } from "next";
import { notFound } from "next/navigation";
import { api } from "@/lib/api";
import { requireDeveloper } from "@/lib/auth";
import { Card } from "@/components/ui";
import { ApiKeyActions } from "@/components/admin/api-key-actions";
import {
  FailuresTable,
  StatusCodes,
  UsageWindowPicker,
  seriesPoints,
} from "@/components/admin/api-usage-dashboard";
import { UsageColumnChart } from "@/components/admin/usage-column-chart";
import {
  compact,
  duration,
  errorRate,
  hoursLabel,
  ownerHref,
  ownerLabel,
  parseUsageHours,
  rankCounts,
} from "@/lib/api-usage-format";

export const metadata: Metadata = { title: "Data API key usage" };
export const dynamic = "force-dynamic";

type Params = Promise<{ id: string }>;
type SearchParams = Promise<{ hours?: string }>;

const LIMIT_LABELS = [
  ["requests_per_min", "Requests / min"],
  ["cost_units_per_min", "Cost units / min"],
  ["requests_per_day", "Requests / day"],
  ["max_concurrency", "Concurrent"],
] as const;

/**
 * One Data API key in full: who owns it, what it may spend, what it has spent
 * and on what, and every request of its that failed recently — with the
 * key's controls on the same page, for acting on what is found.
 */
export default async function AdminApiKeyUsagePage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  const { id: rawId } = await params;
  const id = Number(rawId);
  // Key ids start at 1.
  if (!Number.isInteger(id) || id < 1) notFound();
  await requireDeveloper(`/admin/api-keys/${id}`);
  const hours = parseUsageHours((await searchParams).hours);

  const [detail, tiers] = await Promise.all([
    api.adminApiKeyUsage(id, hours),
    api.adminApiKeyTiers(),
  ]);
  if (!detail) notFound();

  const { key, totals: t } = detail;
  const href = ownerHref(key.owner_type, key.owner_id);
  const owner = ownerLabel(key.owner_type, key.owner_id, key.owner_name);
  const endpoints = Object.entries(detail.endpoints);

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/api-keys" className="text-osrs-parchment-dark/60 hover:text-osrs-gold-bright text-xs underline">
          ← All keys
        </Link>
        <h1 className="text-osrs-gold mt-1 text-xl font-semibold">
          Key #{key.id} {key.label && <span className="text-osrs-parchment">— {key.label}</span>}
        </h1>
        <p className="text-osrs-parchment-dark/70 text-sm">
          Owner:{" "}
          {href ? (
            <Link href={href as Route} className="hover:text-osrs-gold-bright underline">
              {owner}
            </Link>
          ) : (
            owner
          )}{" "}
          ({key.owner_type}) · tier <code>{key.tier}</code> · {key.state}
        </p>
      </div>

      <Card>
        <h2 className="text-osrs-parchment mb-2 text-sm font-semibold">Effective limits</h2>
        <div className="grid gap-3 text-sm sm:grid-cols-4">
          {LIMIT_LABELS.map(([field, label]) => (
            <div key={field}>
              <div className="text-osrs-parchment-dark/60 text-xs">{label}</div>
              <div className="tabular-nums">
                {key.limits?.[field] != null ? key.limits[field]!.toLocaleString("en-US") : "—"}
                {key.overrides[field] != null && (
                  <span className="ml-1 text-xs text-sky-300">override</span>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>

      <ApiKeyActions initialKey={key} tiers={tiers} />

      <UsageWindowPicker hours={hours} basePath={`/admin/api-keys/${id}`} />

      {!detail.available ? (
        <Card>
          <p className="text-osrs-parchment-dark/70 text-sm">
            Usage metering is unavailable (Redis unreachable), so this key&apos;s numbers cannot be
            shown right now.
          </p>
        </Card>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-4">
            {[
              ["Requests", compact(t.requests)],
              ["Cost units", compact(t.cost)],
              ["Players returned", compact(t.players)],
              ["Server time", duration(t.duration_ms)],
              ["Avg / peak", `${duration(t.avg_ms)} / ${duration(t.max_ms)}`],
              ["Error rate", errorRate(t.errors ?? 0, t.requests ?? 0)],
              ["Rate-limited (429)", compact(t.limited)],
              ["Slow (≥1 s)", compact(t.slow)],
            ].map(([label, value]) => (
              <Card key={label}>
                <div className="text-osrs-parchment-dark/60 text-xs">{label}</div>
                <div className="text-osrs-gold text-xl font-semibold tabular-nums">{value}</div>
              </Card>
            ))}
          </div>

          <Card>
            <UsageColumnChart
              title={`Requests per hour, last ${hoursLabel(hours)}`}
              points={seriesPoints(detail.series, "hour")}
              granularity="hour"
              valueLabel="requests"
            />
          </Card>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <h2 className="text-osrs-parchment mb-2 text-sm font-semibold">Endpoints</h2>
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
              <StatusCodes codes={detail.codes} />
              <Card>
                <h2 className="text-osrs-parchment mb-2 text-sm font-semibold">
                  Sections asked for
                </h2>
                {rankCounts(detail.sections).length === 0 ? (
                  <p className="text-osrs-parchment-dark/60 text-xs">None recorded in this window.</p>
                ) : (
                  <table className="w-full text-xs">
                    <tbody className="tabular-nums">
                      {rankCounts(detail.sections).map(([name, n]) => (
                        <tr key={name} className="border-t border-white/5 first:border-0">
                          <td className="py-1 pr-3">
                            <code>{name}</code>
                          </td>
                          <td className="py-1 text-right">{n.toLocaleString("en-US")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </Card>
            </div>
          </div>
        </>
      )}

      <div>
        <h2 className="text-osrs-gold mb-1 text-lg font-semibold">Recent failed requests</h2>
        <p className="text-osrs-parchment-dark/70 mb-3 text-sm">
          The last 100 kept for this key (8 days), including calls refused at authentication
          that named this key.
        </p>
        <Card>
          <FailuresTable failures={detail.failures} showKey={false} />
        </Card>
      </div>

      <div>
        <h2 className="text-osrs-gold mb-1 text-lg font-semibold">The owner&apos;s other keys</h2>
        {detail.owner_keys.length === 0 ? (
          <p className="text-osrs-parchment-dark/70 text-sm">None.</p>
        ) : (
          <Card>
            <table className="w-full text-xs">
              <tbody>
                {detail.owner_keys.map((k) => (
                  <tr key={k.id} className="border-t border-white/5 first:border-0">
                    <td className="py-1 pr-3">
                      <Link href={`/admin/api-keys/${k.id}` as Route} className="hover:text-osrs-gold-bright underline">
                        <code>{k.display}</code>
                      </Link>
                    </td>
                    <td className="py-1 pr-3">{k.label}</td>
                    <td className="py-1 pr-3">{k.tier}</td>
                    <td className="py-1">{k.state}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </div>
    </div>
  );
}
