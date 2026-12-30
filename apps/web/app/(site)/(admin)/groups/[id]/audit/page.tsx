import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { api, type GroupAuditEntry } from "@/lib/api";
import { requireGroupAdminPage } from "@/lib/auth";
import { LocalTime } from "@/components/local-time";
import { Button, EmptyState } from "@/components/ui";
import {
  AUDIT_CATEGORIES,
  actionLabel,
  payloadDiff,
  settingField,
  settingSection,
  settingValue,
  settingVariant,
  type AuditValue,
} from "@/lib/group-audit";
import { type Translator } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Audit log") };
}

export const dynamic = "force-dynamic";

type Params = Promise<{ id: string }>;
type SearchParams = Promise<{ category?: string; actor?: string; q?: string; page?: string }>;

const field =
  "border-osrs-bronze/40 bg-osrs-brown-dark/40 focus:border-osrs-gold rounded border px-3 py-2 text-sm outline-none";
const pager = "border-osrs-bronze/50 hover:bg-osrs-bronze/30 rounded border px-3 py-1";

/** Read-only log of who changed what on this clan's admin pages. */
export default async function GroupAuditPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const groupId = Number(id);
  if (!Number.isFinite(groupId)) notFound();
  await requireGroupAdminPage(groupId);
  const t = await getT();

  // A hand-edited URL falls back to "no filter" rather than an error page.
  const one = (v: unknown) => (typeof v === "string" ? v : "");
  const category = AUDIT_CATEGORIES.some((c) => c.key === sp.category) ? one(sp.category) : "";
  const actor = /^\d+$/.test(one(sp.actor)) ? one(sp.actor) : "";
  const q = one(sp.q).trim();
  const page = Math.max(1, Math.floor(Number(sp.page)) || 1);

  const [log, channelList] = await Promise.all([
    api.groupAudit(groupId, { category, actor, q, page }),
    api.groupDiscordChannels(groupId).catch(() => null),
  ]);
  const channels = new Map((channelList?.channels ?? []).map((c) => [c.id, c.name]));
  const pages = Math.max(1, Math.ceil(log.meta.total / Math.max(1, log.meta.limit)));

  const href = (over: { category?: string; page?: number }) => {
    const qs = new URLSearchParams();
    const cat = over.category ?? category;
    if (cat) qs.set("category", cat);
    if (actor) qs.set("actor", actor);
    if (q) qs.set("q", q);
    if (over.page && over.page > 1) qs.set("page", String(over.page));
    const s = qs.toString();
    return `/groups/${groupId}/audit${s ? `?${s}` : ""}` as Route;
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-osrs-gold text-lg font-semibold">{t("Audit log")}</h2>
        <p className="text-osrs-parchment-dark/70 text-sm">
          {t("Who changed what on this clan's admin pages.")}{" "}
          {t(
            "Changes inside an event are on that event's own Audit tab. Points settings changes aren't listed here yet.",
          )}
        </p>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {AUDIT_CATEGORIES.map((c) => (
          <Link
            key={c.key}
            href={href({ category: c.key })}
            aria-current={c.key === category ? "true" : undefined}
            className={`rounded-full border px-3 py-1 text-xs transition ${
              c.key === category
                ? "border-osrs-gold bg-osrs-gold/20 text-osrs-gold"
                : "border-osrs-bronze/40 text-osrs-parchment-dark/70 hover:bg-osrs-bronze/10"
            }`}
          >
            {t(c.label)}
          </Link>
        ))}
      </div>

      <form method="get" className="flex flex-wrap items-end gap-2" key={`${category}|${actor}|${q}`}>
        {category && <input type="hidden" name="category" value={category} />}
        <label className="block">
          <span className="text-osrs-parchment-dark/60 mb-1 block text-xs">{t("Setting or action")}</span>
          <input name="q" defaultValue={q} maxLength={100} className={`${field} w-56`} />
        </label>
        <label className="block">
          <span className="text-osrs-parchment-dark/60 mb-1 block text-xs">{t("Changed by")}</span>
          <select name="actor" defaultValue={actor} className={`${field} w-48`}>
            <option value="">{t("Everyone")}</option>
            {log.actors.map((a) => (
              <option key={a.user_id} value={a.user_id}>
                {a.username || `#${a.user_id}`}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" variant="secondary">
          {t("Apply")}
        </Button>
        {(q || actor) && (
          <Link
            href={`/groups/${groupId}/audit${category ? `?category=${category}` : ""}` as Route}
            className="border-osrs-bronze/50 hover:bg-osrs-bronze/30 rounded border px-3 py-2 text-sm"
          >
            {t("Clear")}
          </Link>
        )}
      </form>

      {log.entries.length === 0 ? (
        <EmptyState
          title={q || actor || category ? t("Nothing matches these filters") : t("No changes recorded yet")}
        />
      ) : (
        <ul className="border-osrs-bronze/20 divide-osrs-bronze/15 divide-y rounded border">
          {log.entries.map((e) => (
            <Entry key={e.id} entry={e} channels={channels} t={t} />
          ))}
        </ul>
      )}

      {(pages > 1 || page > 1) && (
        <nav className="text-osrs-parchment-dark/60 flex items-center justify-between text-sm">
          <span>
            {t("Page {page} of {pages} · {total} total", { page, pages, total: log.meta.total })}
          </span>
          <span className="flex gap-2">
            {page > 1 && (
              <Link href={href({ page: Math.min(page - 1, pages) })} className={pager}>
                {t("Newer")}
              </Link>
            )}
            {page < pages && (
              <Link href={href({ page: page + 1 })} className={pager}>
                {t("Older")}
              </Link>
            )}
          </span>
        </nav>
      )}
    </div>
  );
}

function Entry({
  entry,
  channels,
  t,
}: {
  entry: GroupAuditEntry;
  channels: ReadonlyMap<string, string>;
  t: Translator;
}) {
  const { setting } = entry;
  const diff = setting ? [] : payloadDiff(entry);
  return (
    <li className="px-4 py-3 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="min-w-0 break-words">
          <span className="text-osrs-parchment font-medium">
            {setting ? settingName(setting, t) : t(actionLabel(entry.action))}
          </span>
          {entry.subject && <span className="text-osrs-parchment-dark/80">: {entry.subject}</span>}
        </p>
        <p className="text-osrs-parchment-dark/60 text-xs">
          <span className="text-osrs-parchment-dark">
            {entry.actor ? entry.actor.username || `#${entry.actor.user_id}` : "DropTracker"}
          </span>
          {" · "}
          <LocalTime unix={entry.created_at} />
        </p>
      </div>
      {setting && (
        <p className="text-osrs-parchment-dark/70 mt-1 break-words">
          <Value v={settingValue(setting, entry.before, channels)} t={t} />
          <span aria-hidden> → </span>
          <Value v={settingValue(setting, entry.after, channels)} t={t} strong />
        </p>
      )}
      {diff.length > 0 && (
        <details className="mt-1">
          <summary className="text-osrs-parchment-dark/60 hover:text-osrs-gold-bright cursor-pointer text-xs">
            {t("Show details")}
          </summary>
          <dl className="mt-2 space-y-3">
            {diff.map((d) => (
              <div key={d.field ?? ""}>
                {d.field && <dt className="text-osrs-parchment-dark/70 mb-1 text-xs">{d.field}</dt>}
                <dd className="grid gap-2 sm:grid-cols-2">
                  <Side label={t("Before")} text={d.before} t={t} />
                  <Side label={t("After")} text={d.after} t={t} />
                </dd>
              </div>
            ))}
          </dl>
        </details>
      )}
    </li>
  );
}

/** "Personal bests › In the global top": many labels only make sense under
 *  their settings section. */
function settingName(key: string, t: Translator): string {
  const f = settingField(key);
  const variant = settingVariant(key);
  const section = settingSection(key);
  const label = f ? t(f.label) : key.replace(/_/g, " ");
  const name = section ? `${t(section)} › ${label}` : label;
  return variant ? `${name} (${t(variant)})` : name;
}

function Value({ v, t, strong = false }: { v: AuditValue; t: Translator; strong?: boolean }) {
  if (v.kind === "text") {
    return <span className={`whitespace-pre-wrap ${strong ? "text-osrs-parchment" : ""}`}>{v.text}</span>;
  }
  const label = { on: t("On"), off: t("Off"), hidden: t("Hidden"), unset: t("Not set") }[v.kind];
  const muted = v.kind === "hidden" || v.kind === "unset";
  return <span className={muted ? "italic opacity-70" : strong ? "text-osrs-parchment" : ""}>{label}</span>;
}

function Side({ label, text, t }: { label: string; text: string | null; t: Translator }) {
  return (
    <div className="min-w-0">
      <div className="text-osrs-parchment-dark/50 mb-1 text-[11px]">{label}</div>
      <pre className="bg-osrs-brown-dark/80 border-osrs-bronze/20 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded border p-2 text-xs">
        {text ?? t("Not set")}
      </pre>
    </div>
  );
}
