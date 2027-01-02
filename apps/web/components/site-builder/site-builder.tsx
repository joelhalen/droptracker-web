"use client";

/**
 * Group mini-site builder shell (sites-v1): claim flow, appearance (theme +
 * palette + custom CSS + roster toggle), navigation editor, page management,
 * and the drag-and-drop page editor (page-editor.tsx).
 *
 * Palette inputs default to the ACTIVE THEME's preset value for each key —
 * not #000000 — so the pickers always show the color the site actually
 * renders with until overridden. All persistence flows through Server
 * Actions that re-check admin + entitlement.
 */
import { useMemo, useState, useTransition } from "react";
import type {
  GroupProfile,
  SiteAdmin,
  SiteMeta,
  SiteNavItem,
  SitePageDetail,
  SitePageSummary,
  SiteMode,
} from "@droptracker/api-types";
import { SITE_SUBDOMAIN_RE, SITE_PAGE_SLUG_RE } from "@droptracker/api-types";
import type { SubscriptionTier } from "@droptracker/api-types";
import { SITE_THEMES, type SiteThemeKey } from "@/lib/site-themes";
import { lowestTierWithEntitlement } from "@/lib/entitlements";
import { Alert, Button, buttonVariants, Card, Input, Select, Textarea } from "@/components/ui";
import { Field, type Block } from "./block-forms";
import { PageEditor } from "./page-editor";
import { msg } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/groups";
import {
  claimSiteAction,
  createSitePageAction,
  deleteSitePageAction,
  loadSitePageAction,
  publishSiteAction,
  publishSitePageAction,
  saveSitePageAction,
  updateSiteAction,
} from "@/app/(site)/(admin)/groups/[id]/website/actions";

// The "Show a site I build" mode was retired with web137a: groups design
// their DropTracker page in Page design instead, and the address points there.
const MODE_OPTIONS: Array<{ value: SiteMode; label: string; help: string }> = [
  {
    value: "group_page",
    label: msg("Our DropTracker page"),
    help: msg("Visitors land on your group page, in the design you made in Page design."),
  },
  {
    value: "redirect",
    label: msg("Redirect somewhere else"),
    help: msg("Your Discord invite, forum, or any https:// link."),
  },
];

const PALETTE_EDIT_KEYS: Array<{ key: string; label: string }> = [
  { key: "--dt-gold", label: msg("Accent") },
  { key: "--dt-gold-bright", label: msg("Accent bright") },
  { key: "--dt-text", label: msg("Text") },
  { key: "--dt-surface-0", label: msg("Background") },
  { key: "--dt-surface-1", label: msg("Panels") },
  { key: "--dt-bronze", label: msg("Borders/buttons") },
];

/** The color the picker should show when no override is saved: the active
 *  theme's own value for that variable (never black). */
function themeDefault(themeKey: string, varKey: string): string {
  const preset = SITE_THEMES[themeKey as SiteThemeKey] ?? SITE_THEMES.dusk;
  const value = preset[varKey] ?? "#000000";
  return value.startsWith("#") ? value : "#000000";
}

export function SiteBuilder({
  groupId,
  initialSite,
  meta,
  group,
  canBuild,
  tiers = [],
}: {
  groupId: number;
  initialSite: SiteAdmin | null;
  meta: SiteMeta;
  group: GroupProfile;
  /** Whether this group may use the builder half (custom_site entitlement). */
  canBuild: boolean;
  /** Names the plan in the upgrade prompt. */
  tiers?: SubscriptionTier[];
}) {
  const t = useT();
  const [site, setSite] = useState<SiteAdmin | null>(initialSite);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // claim form
  const [claimSub, setClaimSub] = useState("");
  const [tosAccepted, setTosAccepted] = useState(false);
  const claimShapeOk = SITE_SUBDOMAIN_RE.test(claimSub) && !claimSub.startsWith("xn--");
  const claimReserved = useMemo(
    () => meta.reserved_subdomains.includes(claimSub),
    [claimSub, meta.reserved_subdomains],
  );

  // appearance
  const [themeKey, setThemeKey] = useState(initialSite?.theme_key ?? "dusk");
  const [palette, setPalette] = useState<Record<string, string>>(initialSite?.palette ?? {});
  const [css, setCss] = useState(initialSite?.custom_css_source ?? "");
  const [rosterPublic, setRosterPublic] = useState(initialSite?.roster_public ?? false);

  // navigation
  const [nav, setNav] = useState<SiteNavItem[]>(initialSite?.nav ?? []);

  // what the subdomain does
  const [mode, setMode] = useState<SiteMode>(initialSite?.mode === "builder" || !initialSite ? "group_page" : initialSite.mode);
  const [redirectUrl, setRedirectUrl] = useState(initialSite?.redirect_url ?? "");

  // page editor
  const [editing, setEditing] = useState<SitePageDetail | null>(null);
  const [editorDirty, setEditorDirty] = useState(false);

  // new page form
  const [newSlug, setNewSlug] = useState("");
  const [newTitle, setNewTitle] = useState("");

  function run<T>(
    fn: () => Promise<{ ok: true; data: T } | { ok: false; error: string }>,
    then?: (data: T) => void,
  ) {
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const result = await fn();
      if (result.ok) then?.(result.data);
      else setError(result.error);
    });
  }

  const planName = lowestTierWithEntitlement(tiers, "custom_site")?.name ?? null;
  const upsell = (
    <Card className="border-osrs-gold/30">
      <h2 className="text-osrs-gold text-lg font-semibold">{t("A short address for your clan")}</h2>
      <p className="text-osrs-parchment-dark/80 mt-2 max-w-2xl text-sm">
        {planName
          ? t(
              "A {domain} address that sends visitors to your group page or any link you choose, alongside a fully custom group page. Both come with the {plan} plan and above.",
              { domain: meta.sites_domain, plan: planName },
            )
          : t(
              "A {domain} address that sends visitors to your group page or any link you choose, alongside a fully custom group page. Both come with a higher plan.",
              { domain: meta.sites_domain },
            )}
      </p>
      <a href={`/groups/${groupId}/subscription`} className={buttonVariants({ variant: "secondary", className: "mt-4" })}>
        {t("View plans")}
      </a>
    </Card>
  );

  if (!site && !canBuild) return upsell;

  if (!site) {
    return (
      <Card>
        <h2 className="text-osrs-gold mb-2 text-lg font-semibold">{t("Claim a short address")}</h2>
        <p className="text-osrs-parchment-dark/80 mb-4 max-w-2xl text-sm">
          {t(
            "A free {domain} address that sends visitors to your group page or any link you choose. 3 to 30 characters: lowercase letters, numbers and hyphens. Your clan needs at least 5 members with a tracked drop in the last 30 days.",
            { domain: meta.sites_domain },
          )}
        </p>
        {error && <Alert variant="error">{error}</Alert>}
        <div className="flex flex-wrap items-center gap-2">
          <Input
            className="w-56"
            placeholder="your-clan"
            value={claimSub}
            onChange={(e) => setClaimSub(e.target.value.toLowerCase().trim())}
          />
          <span className="text-osrs-parchment-dark/70 text-sm">.{meta.sites_domain}</span>
        </div>
        {claimSub && !claimShapeOk && (
          <p className="text-osrs-red mt-2 text-xs">{t("That address isn't a valid subdomain.")}</p>
        )}
        {claimReserved && <p className="text-osrs-red mt-2 text-xs">{t("That address is reserved.")}</p>}
        <label className="mt-4 flex max-w-2xl items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-1"
            checked={tosAccepted}
            onChange={(e) => setTosAccepted(e.target.checked)}
          />
          <span className="text-osrs-parchment-dark/80">
            {t(
              "I accept the hosted-content terms: no impersonation, no credential harvesting, no real-world trading or rule-breaking content. Sites can be suspended for violations.",
            )}
          </span>
        </label>
        <Button
          variant="secondary"
          className="mt-4"
          disabled={!claimShapeOk || claimReserved || !tosAccepted || pending}
          onClick={() => run(() => claimSiteAction(groupId, claimSub), setSite)}
        >
          {pending ? t("Claiming…") : t("Claim address")}
        </Button>
      </Card>
    );
  }

  const openEditor = (page: SitePageSummary) =>
    run(
      () => loadSitePageAction(groupId, page.page_id),
      (detail) => {
        setEditing(detail);
        setEditorDirty(false);
      },
    );

  return (
    <div className="space-y-6">
      {error && <Alert variant="error">{error}</Alert>}
      {notice && <Alert variant="success">{notice}</Alert>}
      {!canBuild && (
        <Alert variant="info">
          {planName
            ? t(
                "Your address is parked while the group is below the {plan} plan: visitors see a card linking to your group page. Renew to switch it back on.",
                { plan: planName },
              )
            : t(
                "Your address is parked while the group is below the required plan: visitors see a card linking to your group page. Renew to switch it back on.",
              )}
        </Alert>
      )}

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-osrs-gold text-lg font-semibold">
              <a href={site.site_url} target="_blank" rel="noopener noreferrer" className="hover:underline">
                {site.site_url}
              </a>
            </h2>
            <p className="text-osrs-parchment-dark/70 text-sm">
              {site.published ? t("Address is live.") : t("Address is switched off.")}
              {site.needs_review && ` ${t("Search-engine indexing is pending review.")}`}
              {site.suspended && ` ${t("SUSPENDED: {reason}", { reason: site.suspend_reason ?? "" })}`}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={pending}
              onClick={() =>
                run(
                  () => publishSiteAction(groupId, !site.published),
                  (s) => {
                    setSite(s);
                    setNotice(s.published ? t("Address switched on.") : t("Address switched off."));
                  },
                )
              }
            >
              {site.published ? t("Switch off") : t("Switch on")}
            </Button>
          </div>
        </div>
      </Card>

      <Card>
        <h3 className="text-osrs-gold mb-1 font-semibold">{t("Where this address goes")}</h3>
        <div className="space-y-2">
          {MODE_OPTIONS.map((opt) => (
            <label
              key={opt.value}
              className={`flex items-start gap-2.5 rounded-lg border p-3 transition-colors ${
                opt.value === "builder" && !canBuild
                  ? "border-osrs-bronze/20 cursor-not-allowed opacity-55"
                  : "cursor-pointer"
              } ${
                mode === opt.value
                  ? "border-osrs-gold/70 bg-osrs-surface-2"
                  : "border-osrs-bronze/30 hover:bg-osrs-surface-2/50"
              }`}
            >
              <input
                type="radio"
                name="site-mode"
                className="mt-1"
                disabled={opt.value === "builder" && !canBuild}
                checked={mode === opt.value}
                onChange={() => setMode(opt.value)}
              />
              <span>
                <span className="block text-sm font-medium">
                  {t(opt.label)}
                  {opt.value === "builder" && !canBuild && (
                    <span className="text-osrs-gold-bright ml-2 text-[10px] font-semibold uppercase">
                      {t("Subscribers")}
                    </span>
                  )}
                </span>
                <span className="text-osrs-parchment-dark/70 block text-xs">{t(opt.help)}</span>
              </span>
            </label>
          ))}
        </div>

        {mode === "redirect" && (
          <div className="mt-3">
            <Field label={t("Send visitors to")}>
              <Input
                placeholder="https://discord.gg/your-invite"
                maxLength={500}
                value={redirectUrl}
                onChange={(e) => setRedirectUrl(e.target.value)}
              />
            </Field>
            <p className="text-osrs-parchment-dark/55 mt-1 text-[11px]">
              {t("Must be a full https:// address, and can't point back at {domain}.", {
                domain: meta.sites_domain,
              })}
            </p>
          </div>
        )}
        {mode === "group_page" && (
          <p className="text-osrs-parchment-dark/70 mt-3 text-xs">
            {t("Visitors will land on your DropTracker group profile.")}
          </p>
        )}

        <button
          type="button"
          disabled={
            pending || (mode === "redirect" && !redirectUrl.trim().toLowerCase().startsWith("https://"))
          }
          className="bg-osrs-bronze hover:bg-osrs-gold hover:text-osrs-brown-dark mt-4 rounded px-4 py-1.5 text-sm font-medium disabled:opacity-50"
          onClick={() =>
            run(
              () =>
                updateSiteAction(groupId, {
                  mode,
                  ...(mode === "redirect" ? { redirect_url: redirectUrl.trim() } : {}),
                }),
              (s2) => {
                setSite(s2);
                setMode(s2.mode);
                setRedirectUrl(s2.redirect_url);
                setNotice(
                  s2.mode === "builder"
                    ? t("Your address now shows the pages you build below.")
                    : t("Your address now redirects to {target}.", { target: s2.redirect_target }),
                );
              },
            )
          }
        >
          {t("Save")}
        </button>
      </Card>

      <Card>
        <h3 className="text-osrs-gold font-semibold">{t("Make the page your own")}</h3>
        <p className="text-osrs-parchment-dark/80 mt-2 text-sm">
          {t(
            "Your group page can carry your own layout, colours and banner. Design it in Page design; this address shows it automatically.",
          )}
        </p>
        <a
          href={`/groups/${groupId}/page-builder`}
          className={buttonVariants({ variant: "secondary", className: "mt-4" })}
        >
          {t("Open Page design")}
        </a>
      </Card>

      {canBuild && mode === "builder" && editing && (
        <PageEditor
          site={{ ...site, nav }}
          meta={meta}
          group={group}
          pageTitle={editing.title}
          pagePublished={editing.published}
          hasUnpublishedChanges={editing.has_draft_changes}
          initialBlocks={editing.draft_blocks as Block[]}
          initialPageCss={editing.custom_css_source ?? ""}
          saving={pending}
          saveError={error}
          onDirtyChange={setEditorDirty}
          onSave={(blocks, pageCss) =>
            run(
              () =>
                saveSitePageAction(groupId, editing.page_id, {
                  blocks,
                  custom_css_source: pageCss,
                }),
              (page) => {
                setEditing(page);
                setSite({
                  ...site,
                  pages: site.pages.map((x) =>
                    x.page_id === page.page_id ? { ...x, has_draft_changes: true } : x,
                  ),
                });
                setNotice(t("Draft saved. Publish the page to put it live."));
              },
            )
          }
          onPublish={(blocks, pageCss, dirty) =>
            run(
              async () => {
                // Publish always publishes what the admin SEES: save the
                // draft first when there are unsaved edits, then copy
                // draft → published.
                if (dirty) {
                  const saved = await saveSitePageAction(groupId, editing.page_id, {
                    blocks,
                    custom_css_source: pageCss,
                  });
                  if (!saved.ok) return saved;
                }
                return publishSitePageAction(groupId, editing.page_id, true, site.subdomain);
              },
              (updated) => {
                setEditing({
                  ...editing,
                  draft_blocks: blocks,
                  published: true,
                  has_draft_changes: false,
                });
                setSite({
                  ...site,
                  pages: site.pages.map((x) => (x.page_id === updated.page_id ? updated : x)),
                });
                setNotice(t("Published “{title}” — live within a minute.", { title: updated.title }));
              },
            )
          }
          onClose={() => setEditing(null)}
        />
      )}

      {canBuild && mode === "builder" && (
      <Card>
        <h3 className="text-osrs-gold mb-3 font-semibold">{t("Pages")}</h3>
        <ul className="divide-osrs-bronze/20 divide-y">
          {site.pages.map((p) => (
            <li key={p.page_id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div>
                <span className="font-medium">{p.title}</span>{" "}
                <span className="text-osrs-parchment-dark/60 text-xs">
                  /{p.slug === "home" ? "" : p.slug}
                  {p.published ? ` · ${t("live")}` : ` · ${t("draft")}`}
                  {p.has_draft_changes && p.published ? ` · ${t("unpublished changes")}` : ""}
                </span>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="border-osrs-bronze/50 hover:bg-osrs-bronze/30 rounded border px-2 py-1 text-xs"
                  onClick={() => {
                    if (editorDirty && !window.confirm(t("Discard unsaved changes?"))) return;
                    openEditor(p);
                  }}
                >
                  {t("Edit")}
                </button>
                <button
                  type="button"
                  disabled={pending}
                  className="border-osrs-bronze/50 hover:bg-osrs-bronze/30 rounded border px-2 py-1 text-xs"
                  onClick={() =>
                    run(
                      () => publishSitePageAction(groupId, p.page_id, !p.published, site.subdomain),
                      (updated) => {
                        setSite({
                          ...site,
                          pages: site.pages.map((x) =>
                            x.page_id === updated.page_id ? updated : x,
                          ),
                        });
                        setNotice(
                          updated.published
                            ? t("Published “{title}”.", { title: updated.title })
                            : t("Unpublished “{title}”.", { title: updated.title }),
                        );
                      },
                    )
                  }
                >
                  {p.published ? t("Unpublish") : t("Publish")}
                </button>
                {p.slug !== "home" && (
                  <button
                    type="button"
                    disabled={pending}
                    className="text-osrs-red rounded px-2 py-1 text-xs"
                    onClick={() => {
                      if (!window.confirm(t("Delete page “{title}”?", { title: p.title }))) return;
                      run(
                        () => deleteSitePageAction(groupId, p.page_id, site.subdomain),
                        () => {
                          setSite({
                            ...site,
                            pages: site.pages.filter((x) => x.page_id !== p.page_id),
                          });
                          if (editing?.page_id === p.page_id) setEditing(null);
                        },
                      );
                    }}
                  >
                    {t("Delete")}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
        {site.pages.length < meta.limits.max_pages && (
          <div className="border-osrs-bronze/20 mt-3 flex flex-wrap items-center gap-2 border-t pt-3">
            <Input
              className="w-40"
              placeholder={t("page-slug")}
              value={newSlug}
              onChange={(e) => setNewSlug(e.target.value.toLowerCase().trim())}
            />
            <Input
              className="w-56"
              placeholder={t("Page title")}
              maxLength={80}
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
            />
            <Button
              variant="secondary"
              size="sm"
              disabled={pending || !SITE_PAGE_SLUG_RE.test(newSlug) || !newTitle.trim()}
              onClick={() =>
                run(
                  () => createSitePageAction(groupId, newSlug, newTitle.trim()),
                  (page) => {
                    setSite({ ...site, pages: [...site.pages, page] });
                    setNewSlug("");
                    setNewTitle("");
                  },
                )
              }
            >
              {t("Add page")}
            </Button>
          </div>
        )}
      </Card>

      )}

      {canBuild && mode === "builder" && (
      <Card>
        <h3 className="text-osrs-gold mb-1 font-semibold">{t("Navigation")}</h3>
        <p className="text-osrs-parchment-dark/60 mb-3 text-xs">
          {t(
            "The links in your site's header, in order. Point each at one of your pages or an external https:// link.",
          )}
        </p>
        <div className="space-y-2">
          {nav.map((item, i) => {
            const isPage = item.page_slug != null;
            return (
              <div key={i} className="flex flex-wrap items-center gap-2">
                <Input
                  className="w-36"
                  placeholder={t("Label")}
                  maxLength={40}
                  value={item.label}
                  onChange={(e) =>
                    setNav(nav.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))
                  }
                />
                <Select
                  value={isPage ? "page" : "link"}
                  onChange={(e) =>
                    setNav(
                      nav.map((x, j) =>
                        j === i
                          ? e.target.value === "page"
                            ? { label: x.label, page_slug: site.pages[0]?.slug ?? "home" }
                            : { label: x.label, href: "https://" }
                          : x,
                      ),
                    )
                  }
                >
                  <option value="page">{t("Page")}</option>
                  <option value="link">{t("External link")}</option>
                </Select>
                {isPage ? (
                  <Select
                    value={item.page_slug}
                    onChange={(e) =>
                      setNav(
                        nav.map((x, j) => (j === i ? { ...x, page_slug: e.target.value } : x)),
                      )
                    }
                  >
                    {site.pages.map((p) => (
                      <option key={p.slug} value={p.slug}>
                        {p.title} (/{p.slug === "home" ? "" : p.slug})
                      </option>
                    ))}
                  </Select>
                ) : (
                  <Input
                    className="min-w-56 flex-1"
                    placeholder="https://…"
                    maxLength={300}
                    value={item.href ?? ""}
                    onChange={(e) =>
                      setNav(nav.map((x, j) => (j === i ? { ...x, href: e.target.value } : x)))
                    }
                  />
                )}
                <span className="flex gap-1">
                  <button
                    type="button"
                    disabled={i === 0}
                    className="border-osrs-bronze/40 rounded border px-1.5 text-xs disabled:opacity-30"
                    onClick={() => {
                      const next = [...nav];
                      [next[i - 1], next[i]] = [next[i]!, next[i - 1]!];
                      setNav(next);
                    }}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    disabled={i === nav.length - 1}
                    className="border-osrs-bronze/40 rounded border px-1.5 text-xs disabled:opacity-30"
                    onClick={() => {
                      const next = [...nav];
                      [next[i], next[i + 1]] = [next[i + 1]!, next[i]!];
                      setNav(next);
                    }}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="text-osrs-red px-1.5 text-xs"
                    onClick={() => setNav(nav.filter((_, j) => j !== i))}
                  >
                    ✕
                  </button>
                </span>
              </div>
            );
          })}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {nav.length < meta.limits.max_nav_items && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                setNav([...nav, { label: t("Home"), page_slug: site.pages[0]?.slug ?? "home" }])
              }
            >
              {t("+ Add entry")}
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            disabled={pending || nav.some((n) => !n.label.trim())}
            onClick={() =>
              run(
                () => updateSiteAction(groupId, { nav }),
                (s) => {
                  setSite(s);
                  setNav(s.nav);
                  setNotice(t("Navigation saved."));
                },
              )
            }
          >
            {t("Save navigation")}
          </Button>
        </div>
      </Card>

      )}

      {canBuild && mode === "builder" && (
      <Card>
        <h3 className="text-osrs-gold mb-3 font-semibold">{t("Appearance")}</h3>
        <div className="flex flex-wrap items-end gap-4">
          <Field label={t("Theme")}>
            <Select
              value={themeKey}
              onChange={(e) => setThemeKey(e.target.value)}
            >
              {meta.theme_keys.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </Select>
          </Field>
          {PALETTE_EDIT_KEYS.map(({ key, label }) => (
            <Field key={key} label={t(label)}>
              <span className="flex items-center gap-1">
                <input
                  type="color"
                  className="h-9 w-14 cursor-pointer rounded border-0 bg-transparent"
                  value={palette[key] ?? themeDefault(themeKey, key)}
                  onChange={(e) => setPalette({ ...palette, [key]: e.target.value })}
                />
                {palette[key] && (
                  <button
                    type="button"
                    title={t("Reset to theme default")}
                    className="text-osrs-parchment-dark/60 hover:text-osrs-gold text-xs"
                    onClick={() => {
                      const next = { ...palette };
                      delete next[key];
                      setPalette(next);
                    }}
                  >
                    ↺
                  </button>
                )}
              </span>
            </Field>
          ))}
          <button
            type="button"
            className="text-osrs-parchment-dark/70 text-sm underline"
            onClick={() => setPalette({})}
          >
            {t("reset all colors")}
          </button>
        </div>
        <label className="mt-4 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={rosterPublic}
            onChange={(e) => setRosterPublic(e.target.checked)}
          />
          <span className="text-osrs-parchment-dark/80">
            {t(
              "Public member roster — lets the \"Member roster\" block list your members (hidden players are always excluded)",
            )}
          </span>
        </label>
        <div className="mt-4">
          <Field
            label={t("Custom CSS (advanced — max {size} KB; validated on save)", {
              size: Math.floor(meta.limits.max_custom_css_bytes / 1024),
            })}
          >
            <Textarea
              className="min-h-28 font-mono text-xs"
              value={css}
              onChange={(e) => setCss(e.target.value)}
              placeholder=".my-banner { border: 2px solid var(--dt-gold); }"
            />
          </Field>
        </div>
        <button
          type="button"
          disabled={pending}
          className="bg-osrs-bronze hover:bg-osrs-gold hover:text-osrs-brown-dark mt-3 rounded px-4 py-1.5 text-sm font-medium"
          onClick={() =>
            run(
              () =>
                updateSiteAction(groupId, {
                  theme_key: themeKey,
                  palette,
                  custom_css_source: css,
                  roster_public: rosterPublic,
                }),
              (s) => {
                setSite(s);
                setNotice(t("Appearance saved."));
              },
            )
          }
        >
          {t("Save appearance")}
        </button>
      </Card>
      )}
    </div>
  );
}
