"use client";

/**
 * /admin/sites: addresses waiting for review first, then abuse reports, then
 * everything else. Staff alerts in Discord link to a card here (#s{site_id}).
 */
import { useState, useTransition } from "react";
import type { AdminSite, AdminSiteReport, AdminSiteState } from "@droptracker/api-types";
import { Button, Card } from "@/components/ui";
import { formatRelativeTime } from "@/lib/format";
import { adminSiteAction } from "@/app/(site)/(admin)/admin/sites/actions";

const STATES: Record<AdminSiteState, { text: string; tone: string }> = {
  live: { text: "Live", tone: "text-osrs-green" },
  off: { text: "Switched off", tone: "text-osrs-parchment-dark/70" },
  suspended: { text: "Suspended", tone: "text-osrs-red" },
  released: { text: "Released", tone: "text-osrs-parchment-dark/70" },
};

const linkClass = "text-osrs-gold break-all hover:underline";

function SiteCard({ site, canAct }: { site: AdminSite; canAct: boolean }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const state = STATES[site.state];

  function act(action: "review" | "suspend" | "unsuspend") {
    let reason: string | undefined;
    if (action === "suspend") {
      reason = window.prompt(`Why suspend ${site.subdomain}? The clan sees this.`)?.trim();
      if (!reason) return;
    }
    setError(null);
    startTransition(async () => {
      const res = await adminSiteAction(site.site_id, action, reason);
      if (res.error) setError(res.error);
    });
  }

  return (
    <Card id={`s${site.site_id}`} className="scroll-mt-24 space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <a href={site.site_url ?? undefined} target="_blank" rel="noopener noreferrer" className={`${linkClass} font-semibold`}>
          {site.site_url ?? site.subdomain}
        </a>
        <span className={`text-xs font-medium ${state.tone}`}>{state.text}</span>
      </div>
      <p className="text-osrs-parchment-dark/80 text-sm">
        <a href={`/groups/${site.group_id}`} className={linkClass}>
          {site.group_name ?? `Group #${site.group_id}`}
        </a>
        {site.event_id !== null && (
          <>
            {" · "}
            <a href={`/events/${site.event_id}`} className={linkClass}>
              Event #{site.event_id}
            </a>
          </>
        )}
        {site.updated_at !== null && ` · changed ${formatRelativeTime(site.updated_at)}`}
        {site.reviewed_at !== null && ` · reviewed ${formatRelativeTime(site.reviewed_at)}`}
      </p>
      {site.needs_review ? (
        <ul className="text-osrs-parchment text-sm break-words">
          {site.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      ) : (
        site.opens && <p className="text-osrs-parchment-dark/80 text-sm break-all">Opens {site.opens}</p>
      )}
      {site.suspend_reason && <p className="text-osrs-red text-sm">Suspended: {site.suspend_reason}</p>}
      {canAct && (
        <div className="flex flex-wrap gap-2">
          {site.needs_review && (
            <Button size="sm" disabled={pending} onClick={() => act("review")}>
              Mark reviewed
            </Button>
          )}
          {site.state === "suspended" ? (
            <Button size="sm" variant="secondary" disabled={pending} onClick={() => act("unsuspend")}>
              Lift suspension
            </Button>
          ) : (
            <Button size="sm" variant="secondary" disabled={pending} onClick={() => act("suspend")}>
              Suspend
            </Button>
          )}
        </div>
      )}
      {error && <p className="text-osrs-red text-sm">{error}</p>}
    </Card>
  );
}

function SiteList({ title, sites, canAct }: { title: string; sites: AdminSite[]; canAct: boolean }) {
  return (
    <section className="space-y-3">
      <h2 className="text-osrs-gold text-lg font-semibold">
        {title} ({sites.length})
      </h2>
      {sites.length === 0 ? (
        <p className="text-osrs-parchment-dark/70 text-sm">None right now.</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {sites.map((s) => (
            <SiteCard key={s.site_id} site={s} canAct={canAct} />
          ))}
        </div>
      )}
    </section>
  );
}

export function SitesReview({
  sites,
  reports,
  canAct,
}: {
  sites: AdminSite[];
  reports: AdminSiteReport[];
  canAct: boolean;
}) {
  return (
    <div className="space-y-8">
      <SiteList title="Needs review" sites={sites.filter((s) => s.needs_review)} canAct={canAct} />
      <section className="space-y-3">
        <h2 className="text-osrs-gold text-lg font-semibold">Latest reports ({reports.length})</h2>
        {reports.length === 0 && <p className="text-osrs-parchment-dark/70 text-sm">None yet.</p>}
        {reports.map((r) => {
          const site = sites.find((s) => s.subdomain === r.subdomain);
          return (
            <Card key={r.id} className="space-y-1">
              <p className="text-osrs-parchment-dark/80 text-sm">
                {site ? (
                  <a href={`#s${site.site_id}`} className={linkClass}>
                    {r.subdomain}
                  </a>
                ) : (
                  <span className="break-all">{r.subdomain} (no such address)</span>
                )}
                {r.created_at !== null && ` · ${formatRelativeTime(r.created_at)}`}
              </p>
              <p className="text-osrs-parchment text-sm break-words whitespace-pre-wrap">{r.reason}</p>
            </Card>
          );
        })}
      </section>
      <SiteList title="All other addresses" sites={sites.filter((s) => !s.needs_review)} canAct={canAct} />
    </div>
  );
}
