import type { Metadata, Route } from "next";
import Link from "next/link";
import { CodeBlock } from "@/components/code-block";
import { ScrollPanel } from "@/components/scroll-panel";
import {
  EXAMPLES_CAPTURED_AT,
  EXAMPLE_PLAYER,
  curlFor,
  endpointExample,
  example,
  sectionExample,
  type ApiExample,
} from "@/lib/api-examples";
import {
  API_BASE,
  BUDGETS,
  ENDPOINTS,
  ERRORS,
  requestCost,
  sectionsByCategory,
} from "@/lib/api-reference";
import { msg, rich, type Translator } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    title: t("Data API"),
    description: t(
      "Read DropTracker player and group data from your own app: authentication, rate limits, endpoints and the full section catalogue.",
    ),
  };
}

// Repo-versioned rather than CMS-authored, for the same reason as /privacy: it
// documents code, so it should change in the same review as the code does.

const CONTENTS = [
  { href: "#key", label: msg("Getting a key") },
  { href: "#quickstart", label: msg("Quickstart") },
  { href: "#auth", label: msg("Authentication") },
  { href: "#limits", label: msg("Rate limits") },
  { href: "#cost", label: msg("How requests are priced") },
  { href: "#endpoints", label: msg("Endpoints") },
  { href: "#sections", label: msg("Sections") },
  { href: "#section-examples", label: msg("What each section returns") },
  { href: "#paging", label: msg("Paging a roster") },
  { href: "#submissions", label: msg("Submitting entries") },
  { href: "#clan-points", label: msg("Changing clan points") },
  { href: "#new-members", label: msg("Reading a new member right away") },
  { href: "#errors", label: msg("Errors") },
  { href: "#notes", label: msg("Notes on the data") },
];

function Heading({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className="ink-heading ink-rule mb-3 mt-10 border-b pb-1 text-xl font-semibold">
      {children}
    </h2>
  );
}

/**
 * A captured response, folded away so the page stays scannable. The request
 * line is shown with it: the sample is only meaningful next to what asked.
 */
function ExampleResponse({ ex, summary, t }: { ex: ApiExample; summary?: string; t: Translator }) {
  return (
    <details className="ink-rule mt-3 rounded-md border">
      <summary className="ink-heading cursor-pointer px-3 py-2 text-sm font-medium">
        {summary ?? t("Example response")}{" "}
        <span className="ink-muted font-normal">· HTTP {ex.status}</span>
      </summary>
      <div className="space-y-2 px-3 pb-3">
        <CodeBlock label={t("Request")} code={curlFor(ex)} />
        <CodeBlock label={t("Response · {status}", { status: ex.status })} code={ex.body} />
      </div>
    </details>
  );
}

export default async function DataApiPage() {
  const t = await getT();
  const code = (c: React.ReactNode) => <code>{c}</code>;
  const strong = (c: React.ReactNode) => <strong>{c}</strong>;
  const em = (c: React.ReactNode) => <em>{c}</em>;
  // Worked from the same arithmetic the server uses, so the numbers quoted in
  // the prose cannot drift from the cost table above them.
  const cheapPage = requestCost(["identity", "loot"], 100);
  const everythingPage = requestCost(
    sectionsByCategory().flatMap((g) => g.sections.map((s) => s.key)),
    100,
  );

  return (
    <ScrollPanel>
      <header className="mb-6">
        <h1 className="ink-heading text-2xl font-bold sm:text-3xl">{t("Data API")}</h1>
        <p className="ink-muted mt-2">
          {t(
            "Read your clan's DropTracker data from your own app — stats, collection logs, combat achievements, personal bests, loot and more. Everything here needs an API key, and keys are free.",
          )}
        </p>
      </header>

      <nav aria-label={t("On this page")} className="ink-rule mb-8 rounded-md border p-4">
        <div className="ink-muted mb-2 text-xs font-semibold uppercase tracking-wide">
          {t("On this page")}
        </div>
        <ul className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-3">
          {CONTENTS.map((item) => (
            <li key={item.href}>
              <a href={item.href} className="ink-link">
                {t(item.label)}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <Heading id="key">{t("Getting a key")}</Heading>
      <p className="ink-muted text-sm">
        {t(
          "Keys are free, and each one is approved by DropTracker staff. You ask on the site and say what you're building; that opens a support ticket where staff can ask questions, and approve or decline.",
        )}
      </p>
      <ul className="ink-muted mt-3 list-disc space-y-2 pl-5 text-sm">
        <li>
          {rich(
            t,
            "<strong>For a clan:</strong> a group admin opens the group's admin pages and picks the <strong>API access</strong> tab. The key reads that group's members.",
            { strong },
          )}
        </li>
        <li>
          {rich(
            t,
            "<strong>For yourself:</strong> open <a>API access</a> in your dashboard. The key reads the accounts you have claimed.",
            {
              strong,
              a: (c) => (
                <Link href={"/api-keys" as Route} className="ink-link">
                  {c}
                </Link>
              ),
            },
          )}
        </li>
        <li>
          {rich(
            t,
            "<strong>For every group</strong> (a site that lists clans, for example): open a support ticket and choose API Token Request. Global keys are only issued by hand.",
            { strong },
          )}
        </li>
      </ul>
      <p className="ink-muted mt-3 text-sm">
        {t(
          "Once approved, the person who asked gets a link that shows the key a single time. If you are in the DropTracker Discord, the ticket is a channel there; if not, it lives on the site under My tickets. Every response on this page is a real one, captured from the live API on {date}, so you can see what you would be working with before you ask. Long lists are cut where marked.",
          { date: EXAMPLES_CAPTURED_AT },
        )}
      </p>

      <Heading id="quickstart">{t("Quickstart")}</Heading>
      <ol className="ink-muted mb-4 list-decimal space-y-2 pl-5 text-sm">
        <li>
          {rich(t, "<a>Get a key</a>.", {
            a: (c) => (
              <a href="#key" className="ink-link">
                {c}
              </a>
            ),
          })}
        </li>
        <li>{t("Copy it when it is shown — it is displayed once and cannot be retrieved again.")}</li>
        <li>{t("Send it as a bearer token on every request.")}</li>
      </ol>
      <CodeBlock
        label={t("Your first call")}
        code={`export DT_API_KEY="dtk_12_your_key_here"

curl -H "Authorization: Bearer $DT_API_KEY" \\
  "${API_BASE}/meta"`}
      />
      <p className="ink-muted mt-3 text-sm">
        {t("That returns your key's scope and its current limits. Once it works, ask for some real data:")}
      </p>
      <CodeBlock
        code={`curl -H "Authorization: Bearer $DT_API_KEY" \\
  "${API_BASE}/players/${EXAMPLE_PLAYER}?include=identity,stats,loot"`}
      />
      {example("player") && (
        <ExampleResponse t={t} ex={example("player")!} summary={t("What that returns")} />
      )}

      <Heading id="auth">{t("Authentication")}</Heading>
      <p className="ink-muted text-sm">
        {rich(
          t,
          "Every endpoint except <code>/v2/health</code> needs a key, sent as <code>Authorization: Bearer dtk_…</code>. There is no query-parameter form — a key in a URL ends up in server logs, browser history and <code>Referer</code> headers, so the header is the only way in.",
          { code },
        )}
      </p>
      <p className="ink-muted mt-3 text-sm">
        {rich(
          t,
          "A key sees exactly what its owner could see on the website and nothing more. A <strong>group key</strong> reads that group's members; a <strong>user key</strong> reads the accounts that user has claimed; a <strong>global key</strong> reads every group and every player. Global keys are issued by staff to third-party integrations — a site displaying clan information, for example — and are never self-serve. <code>GET /v2/meta</code> tells you which one you hold, as <code>scope</code>.",
          { strong, code },
        )}
      </p>
      <p className="ink-muted mt-3 text-sm">
        {rich(
          t,
          "<strong>A global key is not a visibility override.</strong> Players who have hidden themselves, and players whose account owner is hidden, are invisible to it — exactly as they are to a signed-out visitor on the website. A <strong>group key</strong> does read its own hidden members, because hiding is about public listings: each player has a <code>hidden</code> field, so please don't show those players publicly.",
          { strong, code },
        )}
      </p>
      <p className="ink-muted mt-3 text-sm">
        {rich(
          t,
          "Missing, malformed, unknown, revoked and expired keys all return the same <code>401</code>. That is deliberate: the id inside a token must not become a way to find out which keys exist.",
          { code },
        )}
      </p>

      <Heading id="limits">{t("Rate limits")}</Heading>
      <p className="ink-muted text-sm">
        {rich(
          t,
          "Limits belong to the <em>key</em>, not to any subscription. Every key starts on the same entry tier, including keys owned by premium groups. Higher tiers are granted by staff once a consumer's traffic has proven well-behaved — so build something that works first, then ask for more room.",
          { em },
        )}
      </p>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="ink-rule ink-heading border-b">
              <th className="py-2 pr-4 font-semibold">{t("Budget")}</th>
              <th className="py-2 font-semibold">{t("What it caps")}</th>
            </tr>
          </thead>
          <tbody className="ink-muted">
            {BUDGETS.map((budget) => (
              <tr key={budget.name} className="ink-rule border-b last:border-0">
                <td className="py-2 pr-4 align-top">
                  <code>{budget.name}</code>
                </td>
                <td className="py-2 align-top">{t(budget.description)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="ink-muted mt-4 text-sm">
        {rich(
          t,
          "Read your own limits from <code>GET /v2/meta</code> at runtime rather than hardcoding them; they change when a key is promoted. Every response also carries them as headers:",
          { code },
        )}
      </p>
      <CodeBlock
        code={`X-RateLimit-Limit            60
X-RateLimit-Remaining        59
X-RateLimit-Reset            1787837280
X-RateLimit-Cost             34400
X-RateLimit-Cost-Limit       200000
X-RateLimit-Cost-Remaining   165600`}
      />
      <p className="ink-muted mt-3 text-sm">
        {rich(
          t,
          "Going over any budget returns <code>429</code> with <code>Retry-After</code> and a <code>limit</code> field naming which one you hit.",
          { code },
        )}
      </p>

      <Heading id="cost">{t("How requests are priced")}</Heading>
      <p className="ink-muted text-sm">
        {t(
          "Not all requests are equal. One player's loot total is a single cached lookup; a hundred players' full collection logs is hundreds of thousands of rows. So instead of counting requests alone, we price them:",
        )}
      </p>
      <CodeBlock code={`cost = number of players x sum of the cost of each requested section`} />
      <p className="ink-muted mt-3 text-sm">
        {rich(
          t,
          "The cost is charged <strong>before</strong> the query runs, so an over-budget request is refused rather than executed and billed afterwards. That is what stops one integration slowing the service down for everyone — including you.",
          { strong },
        )}
      </p>
      <div className="ink-rule mt-4 rounded-md border p-4">
        <div className="ink-heading mb-2 text-sm font-semibold">{t("Worked examples")}</div>
        <ul className="ink-muted space-y-1.5 text-sm">
          <li>
            {rich(
              t,
              "One player, <code>include=identity,loot</code> → costs <strong>{cost}</strong>.",
              { code, strong },
              { cost: requestCost(["identity", "loot"], 1) },
            )}
          </li>
          <li>
            {rich(
              t,
              "A 100-player page of <code>identity,loot</code> → costs <strong>{cost}</strong>.",
              { code, strong },
              { cost: cheapPage },
            )}
          </li>
          <li>
            {rich(
              t,
              "A 100-player page of <code>all</code> → costs <strong>{cost}</strong>.",
              { code, strong },
              { cost: everythingPage.toLocaleString() },
            )}
          </li>
          <li>
            {rich(
              t,
              "<strong>A whole 400-member roster, every section</strong> — four pages — costs <strong>{cost}</strong>, which fits inside one minute on the entry tier with room to spare. Measured end to end: about 10 seconds and 1.1 MB of compressed JSON.",
              { strong },
              { cost: (everythingPage * 4).toLocaleString() },
            )}
          </li>
        </ul>
      </div>
      <p className="ink-muted mt-4 text-sm">
        {rich(
          t,
          "The prices are measured, not estimated — one unit is roughly 0.05 ms of server work per player. That is why the spread is so wide: <code>clog_slots</code> genuinely costs 161x what <code>loot</code> does, and pricing them closer together would mean cheap requests subsidising expensive ones.",
          { code },
        )}
      </p>

      <Heading id="endpoints">{t("Endpoints")}</Heading>
      <p className="ink-muted mb-4 text-sm">
        {rich(t, "Base URL: <base/>", { base: () => <code>{API_BASE}</code> })}
      </p>
      <div className="space-y-5">
        {ENDPOINTS.map((endpoint) => (
          <article key={endpoint.path} className="ink-rule rounded-md border p-4">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="rounded bg-emerald-900/30 px-2 py-0.5 text-xs font-bold tracking-wide text-emerald-900">
                {endpoint.method}
              </span>
              <code className="ink-heading text-sm font-semibold">{endpoint.path}</code>
              {!endpoint.auth && (
                <span className="ink-muted text-xs italic">{t("no key required")}</span>
              )}
            </div>
            <div className="ink-heading mt-2 text-sm font-semibold">{t(endpoint.title)}</div>
            <p className="ink-muted mt-1 text-sm">{t(endpoint.summary)}</p>

            {endpoint.params && (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="ink-rule ink-heading border-b">
                      <th className="py-1.5 pr-4 font-semibold">{t("Parameter")}</th>
                      <th className="py-1.5 pr-4 font-semibold">{t("Default")}</th>
                      <th className="py-1.5 font-semibold">{t("Notes")}</th>
                    </tr>
                  </thead>
                  <tbody className="ink-muted">
                    {endpoint.params.map((param) => (
                      <tr key={param.name} className="ink-rule border-b last:border-0">
                        <td className="py-1.5 pr-4 align-top">
                          <code>{param.name}</code>
                        </td>
                        <td className="py-1.5 pr-4 align-top">
                          {param.default ? <code>{param.default}</code> : "—"}
                        </td>
                        <td className="py-1.5 align-top">{param.description}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {endpoint.example && (
              <div className="mt-3">
                <CodeBlock code={endpoint.example} />
              </div>
            )}
            {endpointExample(endpoint.path) && (
              <ExampleResponse t={t} ex={endpointExample(endpoint.path)!} />
            )}
          </article>
        ))}
      </div>

      <Heading id="sections">{t("Sections")}</Heading>
      <p className="ink-muted text-sm">
        {rich(
          t,
          "<code>?include=</code> takes a comma-separated list, or <code>all</code>. Ask for a section that does not exist and you get a <code>400</code> naming it — rather than a response quietly missing the data you wanted. If one section fails while the others succeed, it comes back as <unavailable/> and the rest of the response is still served.",
          { code, unavailable: () => <code>{'{"error": "unavailable"}'}</code> },
        )}
      </p>
      <p className="ink-muted mt-3 text-sm">
        {rich(
          t,
          "This table is documentation; <code>GET /v2/sections</code> is the authoritative list for whatever version is running.",
          { code },
        )}
      </p>
      {sectionsByCategory().map((group) => (
        <section key={group.category} className="mt-5">
          <h3 className="ink-heading mb-2 text-sm font-semibold uppercase tracking-wide">
            {group.category}
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="ink-rule ink-heading border-b">
                  <th className="py-1.5 pr-4 font-semibold">{t("Section")}</th>
                  <th className="py-1.5 pr-4 font-semibold">{t("Cost")}</th>
                  <th className="py-1.5 font-semibold">{t("Contains")}</th>
                </tr>
              </thead>
              <tbody className="ink-muted">
                {group.sections.map((section) => (
                  <tr key={section.key} className="ink-rule border-b last:border-0">
                    <td className="py-1.5 pr-4 align-top">
                      <code>{section.key}</code>
                    </td>
                    <td className="py-1.5 pr-4 align-top tabular-nums">{section.cost}</td>
                    <td className="py-1.5 align-top">{section.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}

      <h3
        id="section-examples"
        className="ink-heading mb-2 mt-8 text-sm font-semibold uppercase tracking-wide"
      >
        {t("What each section returns")}
      </h3>
      <p className="ink-muted text-sm">
        {rich(
          t,
          "Each of these is what one section added to <path/>, shown without the identity fields every response carries. An empty or <code>null</code> value is real too: it is what you get for a player with nothing recorded in that section.",
          { code, path: () => <code>/v2/players/{EXAMPLE_PLAYER}</code> },
        )}
      </p>
      <div className="mt-2">
        {sectionsByCategory().flatMap((group) =>
          group.sections.map((section) => {
            const ex = sectionExample(section.key);
            return ex ? (
              <ExampleResponse t={t} key={section.key} ex={ex} summary={`include=${section.key}`} />
            ) : null;
          }),
        )}
      </div>

      <div className="ink-rule mt-6 rounded-md border p-4">
        <div className="ink-heading mb-2 text-sm font-semibold">
          {rich(t, "The shape of <code>clog_slots</code>", { code })}
        </div>
        <p className="ink-muted text-sm">
          {rich(
            t,
            "Most collection log slots have a quantity of 1, so repeating that for every slot would triple the response for no information. Slots come back as a sorted id array plus a sparse map of the quantities that are <em>not</em> 1:",
            { em },
          )}
        </p>
        <div className="mt-3">
          <CodeBlock
            code={`"clog_slots": {
  "items": [995, 1149, 11802, 22981],
  "quantities": { "995": 40, "22981": 3 }
}
// 1149 and 11802 are absent from "quantities", so both are 1.`}
          />
        </div>
      </div>

      <div className="ink-rule mt-6 rounded-md border p-4">
        <div className="ink-heading mb-2 text-sm font-semibold">
          {rich(t, "<code>drops</code> — the individual-drop feed", { code })}
        </div>
        <p className="ink-muted text-sm">
          {rich(
            t,
            "Every other section describes a player's <em>state</em>; <code>drops</code> is a stream of <em>events</em>, so it has its own window (<code>since</code> / <code>until</code>, unix seconds UTC, default the last 24 hours, at most 7 days) and its own price: 50 per player per 24 hours of window, rounded up, so a week costs 350. Rows per player are capped by <code>max_drops</code>, newest first, and the payload says when that cap bit. Every entry carries <code>received_at</code> as unix seconds UTC — when DropTracker accepted the submission, not when the drop happened in game, and <code>image_url</code>, the screenshot taken with the drop (null when there is none). Pass <code>min_value</code> (gp) to skip cheap drops, for example <code>min_value=1000000</code> for 1M+ only. Add <code>drop_ids</code> when you need the stable <code>drop_id</code> for exactly-once processing.",
            { code, em },
          )}
        </p>
        <div className="mt-3">
          <CodeBlock
            code={`"drops": {
  "from": 1788264000, "to": 1788350400,
  "count": 2, "truncated": false, "oldest": 1788300000,
  "drops": [
    { "item_id": 4151, "item_name": "Abyssal whip",
      "npc_id": 415, "npc_name": "Abyssal Sire",
      "quantity": 1, "value_each": 2000000, "total_value": 2000000,
      "received_at": 1788343200, "received_at_iso": "2026-09-02T10:00:00",
      "image_url": "https://www.droptracker.io/img/user-upload/...png",
      "drop_id": 203743875 }     // only with include=drop_ids
  ]
}
// truncated: true means more drops than max_drops fell in the window;
// continue with until=<oldest>.`}
          />
        </div>
        <p className="ink-muted mt-3 text-sm">
          {rich(
            t,
            "For a poller: ask for <code>drops,drop_ids</code> with <code>since</code> a few minutes before your last successful poll and dedupe on <code>drop_id</code>. The feed is not part of <code>all</code> — ask for it by name.",
            { code },
          )}
        </p>
      </div>

      <div className="ink-rule mt-6 rounded-md border p-4">
        <div className="ink-heading mb-2 text-sm font-semibold">
          {rich(t, "<code>meta</code> — standing, at no cost", { code })}
        </div>
        <p className="ink-muted text-sm">
          {rich(
            t,
            "<code>include=meta</code> adds where an entity sits on the boards. It is priced at zero because it is: two batched cache reads for the whole page, with no per-player work. On a player it adds ranks and memberships; on a group request it also attaches the group's own row, which describes the <em>group</em> rather than the page — so it reads the same on page 4 of a roster as on page 1.",
            { code, em },
          )}
        </p>
        <div className="mt-3">
          <CodeBlock
            code={`"group": {
  "group_id": 264, "name": "Negevs GIM", "members": 3,
  "month_gp": 59581487, "month_rank": 148, "ranked_groups": 276,
  "all_time_gp": 332662006, "partition": 202608
}

"meta": {                       // per player
  "month_rank": 1623,    "ranked_players": 4465,
  "all_time_rank": 3732, "ranked_players_all_time": 13293,
  "groups": [{ "group_id": 264, "name": "Negevs GIM" }]
}`}
          />
        </div>
        <p className="ink-muted mt-3 text-sm">
          {rich(
            t,
            "On <code>GET /v2/groups</code> each row gains the monthly figures as <code>stats</code>. Two deliberate absences: there is no all-time group <em>rank</em> — monthly group standings are maintained, but deriving an all-time one means summing every group across all history — and <code>all_time_gp</code> is returned for a single group, not on the listing where it would be that work per row. Every figure comes from the same source as the website's leaderboards, so a rank here cannot disagree with a profile page.",
            { code, em },
          )}
        </p>
      </div>

      <Heading id="paging">{t("Paging a roster")}</Heading>
      <p className="ink-muted text-sm">
        {rich(
          t,
          "Group listings page by cursor, not by offset — a deep offset makes the database walk and throw away every row it skips, so page 50 would cost fifty pages of work. Pass the <code>next_cursor</code> from each response back as <code>cursor</code>. It is <code>null</code> on the last page.",
          { code },
        )}
      </p>
      <CodeBlock
        label={t("Walking a whole roster")}
        code={`cursor=""
while : ; do
  page=$(curl -s -H "Authorization: Bearer $DT_API_KEY" \\
    "${API_BASE}/groups/19/players?include=identity,loot&limit=100&cursor=$cursor")
  echo "$page" | jq -c '.players[]'
  cursor=$(echo "$page" | jq -r '.next_cursor // empty')
  [ -z "$cursor" ] && break
done`}
      />

      <Heading id="submissions">{t("Submitting entries")}</Heading>
      <p className="ink-muted text-sm">
        {t(
          "A group key with submissions enabled can send drops, collection log slots, personal bests, combat achievements and pets for the group's members. This is for a clan that already collects screenshots its own way, for example a Discord bot where staff accept each one. Submissions go through the same checks as the website's submit form. Submission access is switched on by DropTracker staff; open a support ticket to ask for it.",
        )}
      </p>
      <p className="ink-muted mt-3 text-sm">
        {rich(
          t,
          "A <strong>pre-approved</strong> key tells us your staff already reviewed what it sends. Its submissions skip your group's manual-submission review, and they count like plugin entries on events your group runs or takes part in. A task or event set to require confirmation still holds them for review. Without pre-approval, a submission goes through your group's normal review like any manual one.",
          { strong },
        )}
      </p>
      <CodeBlock
        label={t("Submit a drop with a screenshot")}
        code={`curl -X POST -H "Authorization: Bearer $DT_API_KEY" \\
  -F type=drop -F player="Zezima" -F item="Abyssal whip" -F npc="Abyssal demon" \\
  -F external_id="discord-msg-1428123456789" -F image=@whip.png \\
  "${API_BASE}/submissions"`}
      />
      <p className="ink-muted mt-3 text-sm">
        {rich(
          t,
          "Send JSON, or <code>multipart/form-data</code> when you attach the screenshot as an <code>image</code> file (PNG, JPEG, WebP or GIF, up to 10 MB). Instead of a file you can pass <code>image_url</code>, but only a Discord attachment link (<code>cdn.discordapp.com</code> or <code>media.discordapp.net</code>). We copy the image, because those links expire.",
          { code },
        )}
      </p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="ink-rule ink-heading border-b">
              <th className="py-1.5 pr-4 font-semibold">{t("Field")}</th>
              <th className="py-1.5 font-semibold">{t("Notes")}</th>
            </tr>
          </thead>
          <tbody className="ink-muted">
            {[
              ["type", msg("drop, clog, pb, ca or pet.")],
              ["player", msg("The member's RSN, or their DropTracker player id. They must be in your group and have used the plugin at least once.")],
              ["item", msg("The item, collection log slot or pet. Needed for drop, clog and pet.")],
              ["npc", msg("Where it came from. Needed for drop, and the boss for pb.")],
              ["quantity, value, kc", msg("Optional, for drops. Leave value out and we price it from the GE.")],
              ["split_with, split_size", msg("Drops: the other players it was split with (a list or comma-separated names), and how many ways it went including the receiver, for players we don't track.")],
              ["raid_solo", msg("Raid loot: true if the raid was done alone. Raid drops need either this or a split.")],
              ["vestige_confirmed", msg("DT2 vestiges only: true if it was the vestige itself. A Gold ring from the boss is submitted as a Gold ring (events count it as the vestige), so a vestige without this is refused.")],
              ["time or time_ms", msg("Personal bests: a time like 1:23.4, or milliseconds. team_size is optional.")],
              ["task, tier", msg("Combat achievements: the task name and its tier (easy to grandmaster).")],
              ["external_id", msg("Your own id for this submission, up to 64 characters. Sending the same one again returns the first answer instead of submitting twice, so retries are safe.")],
              ["obtained_at", msg("When the drop happened, in unix seconds. Narrows the duplicate check below to half an hour either side.")],
              ["skip_if_tracked", msg("Default true. Skips a drop the plugin already recorded for that player (see below).")],
              ["note", msg("Free text for your own records, up to 500 characters.")],
            ].map(([field, notes]) => (
              <tr key={field} className="ink-rule border-b last:border-0">
                <td className="py-1.5 pr-4 align-top">
                  <code>{field}</code>
                </td>
                <td className="py-1.5 align-top">{t(notes)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="ink-muted mt-3 text-sm">
        {rich(
          t,
          "<strong>Drops the plugin already caught.</strong> Members who run the plugin are tracked automatically, so their screenshot would count the same drop twice. With <code>skip_if_tracked</code> on, a drop the plugin recorded for that player in the last 12 hours (or within half an hour of <code>obtained_at</code>) comes back as <code>already_tracked</code> and nothing is added. Each tracked drop covers one submission only: if the plugin caught one whip and you send two, the second is recorded. If we matched the wrong drop, send it again with <code>skip_if_tracked=false</code>.",
          { strong, code },
        )}
      </p>
      <p className="ink-muted mt-3 text-sm">
        {rich(
          t,
          "The response has an <code>id</code> and a <code>status</code>: <code>accepted</code>, <code>already_tracked</code>, or <code>rejected</code> (status 422, with the reason in <code>detail</code>). Event credit is worked out a moment later, so read <one/> for the drop it created and the event tasks it counted toward. <code>GET /v2/submissions</code> lists your group's recent submissions, newest first, paged by <code>cursor</code>. A key can submit up to 30 times a minute, on top of its normal request budget.",
          { code, one: () => <code>GET /v2/submissions/{"{id}"}</code> },
        )}
      </p>

      <Heading id="clan-points">{t("Changing clan points")}</Heading>
      <p className="ink-muted text-sm">
        {t(
          "A group key with points access can add or remove clan points for the group's members, for example from a Discord bot that rewards event attendance once your staff approve it. Each change is saved like an adjustment made on the website: it shows in your points history and counts on your points board straight away. A group admin switches points access on for a key on the group's API access page, under the key itself.",
        )}
      </p>
      <CodeBlock
        label={t("Give a member 5 points")}
        code={`curl -X POST -H "Authorization: Bearer $DT_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"player": "Zezima", "amount": 5, "reason": "Event attendance", "external_id": "discord-msg-1428123456789"}' \\
  "${API_BASE}/groups/7/points/adjustments"`}
      />
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="ink-rule ink-heading border-b">
              <th className="py-1.5 pr-4 font-semibold">{t("Field")}</th>
              <th className="py-1.5 font-semibold">{t("Notes")}</th>
            </tr>
          </thead>
          <tbody className="ink-muted">
            {[
              ["player", msg("The member's RSN, or their DropTracker player id. They must be in your group.")],
              ["amount", msg("A whole number. Negative removes points. Up to 1,000,000 either way.")],
              ["reason", msg("3 to 120 characters. Shown in your points history.")],
              ["external_id", msg("Optional, up to 64 characters. Sending the same one again within 7 days returns the first answer instead of changing points twice, so retries are safe.")],
            ].map(([field, notes]) => (
              <tr key={field} className="ink-rule border-b last:border-0">
                <td className="py-1.5 pr-4 align-top">
                  <code>{field}</code>
                </td>
                <td className="py-1.5 align-top">{t(notes)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="ink-muted mt-3 text-sm">
        {rich(
          t,
          "A new change answers 201 with its <code>entry_id</code>, the player's new total in <code>new_total</code>, and <code>board_total</code>, the total your board shows for them (larger only when your clan combines a member's accounts). A repeated <code>external_id</code> answers 200 with <code>duplicate: true</code>. A key can make up to 60 changes a minute, on top of its normal request budget. Read the board with <one/>.",
          { code, one: () => <code>GET /v2/groups/{"{group_id}"}/points</code> },
        )}
      </p>

      <Heading id="new-members">{t("Reading a new member right away")}</Heading>
      <p className="ink-muted text-sm">
        {t(
          "A group key reads your group's members, and we refresh that list from your WiseOldMan group a few times a day. If your own site or bot adds a player to your WiseOldMan group when they join, you do not have to wait for the next refresh: tell us who joined and we check that one player against your WiseOldMan group. If they are in it, your key can read them from that moment.",
        )}
      </p>
      <CodeBlock
        label={t("Confirm a member who just joined")}
        code={`curl -X POST -H "Authorization: Bearer $DT_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"player": "Zezima"}' \\
  "${API_BASE}/groups/7/members/confirm"`}
      />
      <p className="ink-muted mt-3 text-sm">
        {rich(
          t,
          "<code>player</code> is an RSN or a DropTracker player id. The answer is 200 with <code>status</code> set to <code>added</code> or <code>already_member</code>. A 409 means nothing changed, with the reason in <code>error</code>: <code>not_in_wom_group</code> (add them to your WiseOldMan group first), <code>opted_out</code> (the player left your clan on DropTracker themselves) or <code>no_wom_group</code>. A 404 means we are not tracking that player yet, which changes once their plugin has sent something. A 503 means WiseOldMan did not answer, so try again shortly. A key can confirm up to 10 members a minute, on top of its normal request budget. This is for the odd new member, not for refreshing a whole roster.",
          { code },
        )}
      </p>

      <Heading id="errors">{t("Errors")}</Heading>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="ink-rule ink-heading border-b">
              <th className="py-2 pr-4 font-semibold">{t("Status")}</th>
              <th className="py-2 pr-4 font-semibold">{t("Meaning")}</th>
              <th className="py-2 font-semibold">{t("What to do")}</th>
            </tr>
          </thead>
          <tbody className="ink-muted">
            {ERRORS.map((error) => (
              <tr key={error.status} className="ink-rule border-b last:border-0">
                <td className="py-2 pr-4 align-top">
                  <code>{error.status}</code>
                </td>
                <td className="py-2 pr-4 align-top">{error.meaning}</td>
                <td className="py-2 align-top">{error.fix}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="ink-muted mt-4 text-sm">
        {rich(
          t,
          "Errors are JSON too, with an <code>error</code> code and a <code>detail</code> you can show a person:",
          { code },
        )}
      </p>
      {example("error_section") && (
        <ExampleResponse t={t} ex={example("error_section")!} summary={t("An unknown section")} />
      )}
      {example("error_scope") && (
        <ExampleResponse t={t} ex={example("error_scope")!} summary={t("Another group's roster")} />
      )}

      <Heading id="notes">{t("Notes on the data")}</Heading>
      <ul className="ink-muted list-disc space-y-2 pl-5 text-sm">
        <li>
          {t("Loot totals come from the same source as the site's leaderboards, so the two can never disagree.")}
        </li>
        <li>
          {rich(
            t,
            "<code>loot_npcs</code> and <code>loot_items</code> are served from hourly rollups. They aggregate whole hours, so a drop from a few minutes ago may not appear immediately.",
            { code },
          )}
        </li>
        <li>
          {rich(
            t,
            "Collection log <code>obtained</code> and <code>total</code> come from the game's own counter, which knows about slots we hold no row for. <code>tracked_items</code> is our row count and will usually be lower — that is expected, not a discrepancy.",
            { code },
          )}
        </li>
        <li>{t("Timestamps are UTC, ISO-8601.")}</li>
        <li>
          {rich(
            t,
            "A collection log slot's first-seen date is when <em>we</em> recorded it, never when the player obtained it.",
            { em },
          )}
        </li>
      </ul>

      <footer className="ink-rule mt-10 border-t pt-4">
        <p className="ink-muted text-sm">
          {rich(
            t,
            "Need a higher tier, or think something here is wrong? Open a <ticket>support ticket</ticket>, or <docs>browse the rest of the docs</docs>.",
            {
              ticket: (c) => (
                <Link href={"/tickets" as Route} className="ink-link">
                  {c}
                </Link>
              ),
              docs: (c) => (
                <Link href="/docs" className="ink-link">
                  {c}
                </Link>
              ),
            },
          )}
        </p>
      </footer>
    </ScrollPanel>
  );
}
