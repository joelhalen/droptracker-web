"use client";
/**
 * Event site settings (web186a): claim an address on the sites domain for one
 * event, open the designer, release the address. Every rule (pilot, perk,
 * live-site limit, name rules, holds) is the Web API's; this shows its answer.
 */
import { useState, useTransition } from "react";
import type { Route } from "next";
import Link from "next/link";
import type { EventSiteState } from "@droptracker/api-types";
import { Alert, Button, Card, Input } from "@/components/ui";
import { useT } from "@/lib/i18n/areas/events";
import { claimEventSite, releaseEventSite } from "@/app/(site)/(admin)/groups/[id]/events/[eventId]/site/actions";

const SUB_RE = /^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/;

function suggestName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30)
    .replace(/-+$/g, "");
}

function fmtDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso.endsWith("Z") || iso.includes("+") ? iso : `${iso}Z`);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

/**
 * ``basePath`` is this page's own path: ``/groups/{id}/events/{eventId}/site``
 * for a clan event, ``/admin/events/{eventId}/site`` for a global one.
 */
export function EventSiteSettings({ basePath, initial }: { basePath: string; initial: EventSiteState }) {
  const t = useT();
  const [state, setState] = useState(initial);
  const [sub, setSub] = useState(() => (initial.site?.subdomain ?? suggestName(initial.event.name)) || "");
  const [tos, setTos] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const eventId = state.event.id;
  const site = state.site && !state.site.released ? state.site : null;
  const builderHref = `${basePath}/builder` as Route;

  const blockedText: Record<string, string> = {
    pilot: t("Event sites are in an early pilot and not open to this group yet."),
    entitlement: t("Your group's plan doesn't include event sites."),
    limit: t("Your group already has {used} of {max} live event sites. Release one to claim another.", {
      used: state.limit.used,
      max: state.limit.max,
    }),
    private: t("Private events can't have a public site. Make the event public first."),
  };

  const claim = () => {
    setError(null);
    start(async () => {
      const res = await claimEventSite(basePath, eventId, sub);
      if (res.ok) setState(res.state);
      else setError(res.error);
    });
  };
  const release = () => {
    if (!site) return;
    if (
      !window.confirm(
        t("Release {address}? The page goes offline now, and the name is held for 30 days, sending visitors to the event on DropTracker.", {
          address: `${site.subdomain}.${state.sites_domain}`,
        }),
      )
    )
      return;
    setError(null);
    start(async () => {
      const res = await releaseEventSite(basePath, eventId, site.subdomain);
      if (res.ok) setState(res.state);
      else setError(res.error);
    });
  };

  if (site) {
    const expires = fmtDate(site.expires_at);
    return (
      <div className="space-y-4">
        {error && <Alert>{error}</Alert>}
        {site.suspended && (
          <Alert>
            {t("This site has been suspended by DropTracker staff.")}
            {site.suspend_reason ? ` ${site.suspend_reason}` : ""}
          </Alert>
        )}
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-osrs-parchment-dark/60 text-xs uppercase">{t("Address")}</div>
              <a href={site.site_url} target="_blank" rel="noreferrer" className="text-osrs-gold-bright text-lg font-semibold hover:underline">
                {site.subdomain}.{state.sites_domain}
              </a>
            </div>
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                site.published ? "bg-green-900/50 text-green-200" : "bg-osrs-surface-3 text-osrs-parchment-dark/80"
              }`}
            >
              {site.published ? t("Published") : t("Not published yet")}
            </span>
          </div>
          <p className="text-osrs-parchment-dark/70 text-sm">
            {site.published
              ? t("Visitors see the page you last published. Changes in the designer stay a draft until you publish again.")
              : t("Design the page, then publish it from the designer. Until then the address shows that the site isn't available.")}
          </p>
          {expires && (
            <p className="text-osrs-parchment-dark/60 text-xs">
              {t("The site stays up until {date}, 30 days after the event ends, then the name is held for another 30 days.", { date: expires })}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Link href={builderHref} className="bg-osrs-gold text-osrs-brown-dark hover:bg-osrs-gold-bright rounded-lg px-4 py-2 text-sm font-semibold">
              {t("Design the page")}
            </Link>
            <Button variant="ghost" onClick={release} loading={pending}>
              {t("Release address")}
            </Button>
          </div>
        </Card>
        {!state.limit.global_event && (
          <p className="text-osrs-parchment-dark/55 text-xs">
            {t("Live event sites: {used} of {max}.", { used: state.limit.used, max: state.limit.max })}
          </p>
        )}
      </div>
    );
  }

  const subError = sub && !SUB_RE.test(sub) ? t("3–30 characters: lowercase letters, numbers and dashes, not at either end.") : null;
  return (
    <div className="space-y-4">
      {error && <Alert>{error}</Alert>}
      {state.blocked_reason && <Alert variant="info">{blockedText[state.blocked_reason] ?? state.blocked_reason}</Alert>}
      {state.site?.released && (
        <Alert variant="info">
          {t("{address} was released. You can claim it again, or pick a new name.", {
            address: `${state.site.subdomain}.${state.sites_domain}`,
          })}
        </Alert>
      )}
      <Card className="space-y-4">
        <label className="block space-y-1.5">
          <span className="text-sm font-medium">{t("Choose an address")}</span>
          <div className="flex items-center gap-1">
            <Input
              value={sub}
              maxLength={30}
              onChange={(e) => setSub(e.target.value.toLowerCase())}
              className="w-64"
              aria-invalid={!!subError}
            />
            <span className="text-osrs-parchment-dark/70 text-sm">.{state.sites_domain}</span>
          </div>
          {subError && <span className="text-xs text-red-300">{subError}</span>}
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={tos} onChange={(e) => setTos(e.target.checked)} className="mt-1" />
          <span>
            {t(
              "I accept the hosted-content terms: no impersonation, no credential harvesting, no real-world trading or rule-breaking content. Sites can be suspended for violations.",
            )}
          </span>
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={claim} loading={pending} disabled={!state.can_claim || !tos || !sub || !!subError}>
            {t("Claim address")}
          </Button>
          {!state.limit.global_event && (
            <span className="text-osrs-parchment-dark/55 text-xs">
              {t("Live event sites: {used} of {max}.", { used: state.limit.used, max: state.limit.max })}
            </span>
          )}
        </div>
      </Card>
      <p className="text-osrs-parchment-dark/55 text-xs">
        {t("You can design the page before claiming an address; publishing needs one.")}{" "}
        <Link href={builderHref} className="text-osrs-gold-bright underline">
          {t("Open the designer")}
        </Link>
      </p>
    </div>
  );
}
