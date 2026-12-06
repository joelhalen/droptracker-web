import type { Metadata, Route } from "next";
import Link from "next/link";
import { CodeBlock } from "@/components/code-block";
import { ScrollPanel } from "@/components/scroll-panel";
import {
  OUR_BASE,
  WOM_BASE,
  WOM_DIFFERENCES,
  WOM_DOCS,
  WOM_ENDPOINTS,
  WOM_EXAMPLES,
  WOM_EXAMPLES_CAPTURED_AT,
  WOM_EXAMPLE_GROUP_ID,
  WOM_EXAMPLE_PLAYER,
  WOM_LIMITS,
  womCurl,
} from "@/lib/wom-api-docs";
import { msg, rich } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    title: t("Wise Old Man compatible API"),
    description: t(
      "Point a tool built for the Wise Old Man API at DropTracker: the same paths and responses, higher limits and fresher numbers.",
    ),
  };
}

// Repo-versioned rather than CMS-authored, like /docs/api: it documents code.

const CONTENTS = [
  { href: "#switch", label: msg("Switching over") },
  { href: "#limits", label: msg("Rate limits") },
  { href: "#endpoints", label: msg("What is supported") },
  { href: "#differences", label: msg("Differences") },
  { href: "#examples", label: msg("Examples") },
  { href: "#freshness", label: msg("How fresh the numbers are") },
];

function Heading({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className="ink-heading ink-rule mb-3 mt-10 border-b pb-1 text-xl font-semibold">
      {children}
    </h2>
  );
}

export default async function WomApiPage() {
  const t = await getT();
  const code = (c: React.ReactNode) => <code>{c}</code>;
  return (
    <ScrollPanel>
      <header className="mb-6">
        <h1 className="ink-heading text-2xl font-bold sm:text-3xl">{t("Wise Old Man compatible API")}</h1>
        <p className="ink-muted mt-2">
          {t(
            "If you have a bot, sheet or site that reads the Wise Old Man API, you can point it at DropTracker. The paths, parameters and responses are the same. The numbers come from the official hiscores, which we read for every player we track, and from the DropTracker plugin for players who run it.",
          )}
        </p>
        <p className="ink-muted mt-2 text-sm">
          {rich(
            t,
            "This page covers how to switch and what differs. For the full list of fields in each response, use <a>Wise Old Man's API reference</a>: ours answers in the same shape.",
            {
              a: (c) => (
                <a href={WOM_DOCS} className="ink-link" target="_blank" rel="noreferrer">
                  {c}
                </a>
              ),
            },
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

      <Heading id="switch">{t("Switching over")}</Heading>
      <ol className="ink-muted list-decimal space-y-2 pl-5 text-sm">
        <li>
          {rich(t, "Get a DropTracker API key. Keys are free: <a>how to get one</a>.", {
            a: (c) => (
              <Link href={"/docs/api#key" as Route} className="ink-link">
                {c}
              </Link>
            ),
          })}
        </li>
        <li>
          {rich(t, "Change the base URL from <from/> to <to/>.", {
            from: () => <code>{WOM_BASE}</code>,
            to: () => <code>{OUR_BASE}</code>,
          })}
        </li>
        <li>
          {rich(
            t,
            "Send your DropTracker key in the <code>x-api-key</code> header, where a Wise Old Man key would go. <code>Authorization: Bearer</code> works too.",
            { code },
          )}
        </li>
      </ol>
      <p className="ink-muted mt-3 text-sm">
        {t(
          "A key is always needed. Any key can read any player or clan we track: this is hiscores data, the same as Wise Old Man serves.",
        )}
      </p>
      <div className="mt-3">
        <CodeBlock label={t("A first request")} code={womCurl(`/players/${WOM_EXAMPLE_PLAYER}`)} />
      </div>

      <Heading id="limits">{t("Rate limits")}</Heading>
      <p className="ink-muted text-sm">
        {t(
          "Limits are per key. Every key starts on Standard. If you need more, ask in the ticket your key was approved in.",
        )}
      </p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="ink-rule border-b">
              <th className="ink-heading py-2 pr-4 font-semibold">{t("Key")}</th>
              <th className="ink-heading py-2 pr-4 font-semibold">{t("Requests a minute")}</th>
              <th className="ink-heading py-2 font-semibold">{t("Requests a day")}</th>
            </tr>
          </thead>
          <tbody>
            {WOM_LIMITS.map((row) => (
              <tr key={row.name} className="ink-rule border-b last:border-0">
                <td className={`py-2 pr-4 ${row.ours ? "ink-heading" : "ink-muted"}`}>{t(row.name)}</td>
                <td className="ink-muted py-2 pr-4">{row.perMinute}</td>
                <td className="ink-muted py-2">{row.perDay}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="ink-muted mt-3 text-sm">
        {rich(
          t,
          "Responses carry <code>RateLimit-Limit</code>, <code>RateLimit-Remaining</code> and <code>RateLimit-Reset</code>, as Wise Old Man's do. Going over returns 429 with a <code>Retry-After</code> header. Pages hold at most 50 results (<code>limit</code> and <code>offset</code>).",
          { code },
        )}
      </p>

      <Heading id="endpoints">{t("What is supported")}</Heading>
      <p className="ink-muted text-sm">
        {t("Each group links to Wise Old Man's reference for the parameters and response fields.")}
      </p>
      {WOM_ENDPOINTS.map((group) => (
        <section key={group.title} className="mt-5">
          <h3 className="ink-heading mb-2 text-base font-semibold">
            {t(group.title)}{" "}
            <a
              href={group.docs}
              className="ink-link text-sm font-normal"
              target="_blank"
              rel="noreferrer"
            >
              {t("reference")}
            </a>
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <tbody>
                {group.endpoints.map((endpoint) => (
                  <tr key={`${endpoint.method} ${endpoint.path}`} className="ink-rule border-b last:border-0">
                    <td className="ink-muted w-14 py-1.5 pr-2 align-top font-mono text-xs">
                      {endpoint.method}
                    </td>
                    <td className="ink-heading py-1.5 pr-4 align-top font-mono text-xs">
                      {endpoint.path}
                    </td>
                    <td className="ink-muted py-1.5 align-top">{t(endpoint.what)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
      <p className="ink-muted mt-4 text-sm">
        {rich(
          t,
          "Periods are <code>day</code>, <code>week</code>, <code>month</code> and <code>year</code>, or a <code>startDate</code> and <code>endDate</code>. Errors come back as <error/>.",
          { code, error: () => <code>{`{"message": "..."}`}</code> },
        )}
      </p>

      <Heading id="differences">{t("Differences from Wise Old Man")}</Heading>
      <dl className="space-y-4 text-sm">
        {WOM_DIFFERENCES.map((item) => (
          <div key={item.title}>
            <dt className="ink-heading font-semibold">{t(item.title)}</dt>
            <dd className="ink-muted mt-1">{t(item.detail)}</dd>
          </div>
        ))}
      </dl>

      <Heading id="examples">{t("Examples")}</Heading>
      <p className="ink-muted text-sm">
        {t(
          "Real responses from the live API, captured on {date} for the player {player} and the clan with Wise Old Man group id {groupId}. Long ones are cut down, and say so.",
          { date: WOM_EXAMPLES_CAPTURED_AT, player: WOM_EXAMPLE_PLAYER, groupId: WOM_EXAMPLE_GROUP_ID },
        )}
      </p>
      {WOM_EXAMPLES.map((ex) => (
        <details key={ex.id} className="ink-rule mt-3 rounded-md border">
          <summary className="ink-heading cursor-pointer px-3 py-2 text-sm font-medium">
            {ex.title} <span className="ink-muted font-normal">· HTTP {ex.status}</span>
          </summary>
          <div className="space-y-2 px-3 pb-3">
            {ex.note ? <p className="ink-muted text-sm">{ex.note}</p> : null}
            <CodeBlock label={t("Request")} code={womCurl(ex.path)} />
            <CodeBlock label={t("Response · {status}", { status: ex.status })} code={ex.body} />
          </div>
        </details>
      ))}

      <Heading id="freshness">{t("How fresh the numbers are")}</Heading>
      <ul className="ink-muted list-disc space-y-2 pl-5 text-sm">
        <li>
          {t(
            "Players who run the DropTracker plugin are updated while they play, and again when they log out.",
          )}
        </li>
        <li>
          {t(
            "Everyone else is read from the official hiscores at least once a day, and more often while they are active or in a running event.",
          )}
        </li>
        <li>
          {rich(
            t,
            "Nobody has to press update. If you want a player read right now, POST to <code>/players/:username</code>.",
            { code },
          )}
        </li>
        <li>
          {t(
            "EHP and EHB use Wise Old Man's published formula and rates, and its achievement definitions. We check our answers against theirs field by field.",
          )}
        </li>
      </ul>
      <p className="ink-muted mt-6 text-sm">
        {rich(
          t,
          "Looking for DropTracker's own data (drops, collection logs, personal bests)? That is the <a>Data API</a>.",
          {
            a: (c) => (
              <Link href={"/docs/api" as Route} className="ink-link">
                {c}
              </Link>
            ),
          },
        )}
      </p>
    </ScrollPanel>
  );
}
