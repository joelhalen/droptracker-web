import { Suspense, cache } from "react";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { api } from "@/lib/api";
import { AuthErrorBanner } from "@/components/auth-error-banner";
import { HomePreviewNote } from "@/components/home-preview-note";
import { CountUp } from "@/components/count-up";
import { HeroSearch } from "@/components/hero-search";
import { EntityChip } from "@/components/ui";
import { toPlayerCard } from "@/lib/entity-card";
import { formatGp } from "@/lib/format";
import { homeAudience } from "@/lib/home-preview";
import { resolvePeriod } from "@/lib/period";
import { entityPath } from "@/lib/slug";
import { intlLocale, msg, rich } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";
import { LivePill, Odometer, OdometerSkeleton } from "../(home)/hero";
import {
  EVENT_KIND_LABEL,
  GLOBAL_GROUP_ID,
  ONLINE_WINDOW_LABEL,
  formatCount,
  formatCountdown,
  liveEvents,
  monthName,
  notableDrops,
  toBoard,
  toFeedItem,
  toPlatformPulse,
  type BoardSet,
  type FeedItem,
} from "../(home)/home-data";
import { Leaderboard, LiveFeed, ServerResync, SessionPulse } from "../(home)/live-board";
import { DiscordPreview, LiveLootboard, type LootboardChoice } from "../(home)/showcase";
import { ModelViews } from "./model-views";
import { RevealOnScroll } from "./reveal";
import { Armoury, type ArmouryItem } from "./armoury";
import { BossStage, type StageBoss } from "./boss-stage";
import { ARMOURY, ASSET_BASE, BOSSES, findItem, type BossInfo } from "./content";
import { rankBosses, shortGp, sumForms, type MonthFigures } from "./lineup";
import { BotCard } from "./bot-card";
import { Champions, type Champion } from "./champions";

/**
 * The homepage, built around the game itself. Served at `/` by the middleware
 * (public since 2026-11-23); `/f5` is its own path.
 *
 * The live homepage (`/`) is a ledger: numbers, feeds and boards. This one
 * keeps those, but opens on what the numbers are about: the bosses, drawn from
 * the game's own models and playing their own animations, the items they are
 * killed for, and the characters of the people at the top of the boards.
 *
 * Same contract as `/`: static with ISR, no cookies/headers/searchParams, every
 * backend read optional. Where live data exists it decides the line-up (bosses
 * are staged richest-this-month first, fresh 10M+ drops lead the armoury);
 * where it does not, the catalogue's own order stands in, so the page is never
 * empty.
 */

export const revalidate = 15;

// No title of its own: the site's default applies. This IS the homepage: the
// middleware serves it at `/` (lib/home-preview.ts). `/f5` is only where the
// file lives, so it points search engines at `/` rather than competing with it.
export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

const RESYNC_SECONDS = 120;
const BOARD_ROWS = 10;
const ARMOURY_CARDS = 6;
const CHAMPIONS = 3;
/** Profiles looked up per render to find characters to show. */
const CHAMPION_LOOKUPS = 12;
/** A model fingerprint is a short hex hash; anything else is not a file we can draw. */
const FINGERPRINT = /^[0-9a-f]{6,32}$/i;

function within<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(null);
      },
    );
  });
}

const getPlatformSummary = cache(() => within(api.platformSummary(), 4_000));

async function HeroOdometer({ month }: { month: string }) {
  const summary = await getPlatformSummary();
  return (
    <Odometer
      seed={summary?.monthly_loot?.value ?? null}
      month={month}
      accounts={summary?.member_count ?? null}
    />
  );
}

function stageBoss(boss: BossInfo, month?: MonthFigures, rank?: number): StageBoss {
  const base = boss.forms[0]!;
  return {
    ...boss,
    href: entityPath("npcs", base.site.id, base.site.name),
    live:
      month && rank
        ? {
            rank,
            loot: `${formatGp(month.loot)} gp`,
            lootShort: shortGp(month.loot),
            drops: formatCount(month.drops),
            players: formatCount(month.players),
          }
        : undefined,
    dropLinks: boss.drops.map((d) => ({ href: entityPath("items", d.itemId, d.name) })),
  };
}

/** What the plugin tracks, each with the game object that stands for it. */
const TRACKED: { name: string; note: string; item: string }[] = [
  { name: msg("Drops"), note: msg("valued at live Grand Exchange prices"), item: "Twisted bow" },
  { name: msg("Personal bests"), note: msg("ranked per boss and team size"), item: "Giant stopwatch" },
  { name: msg("Collection log"), note: msg("every new slot as it fills"), item: "Collection log" },
  { name: msg("Combat achievements"), note: msg("task by task, tier by tier"), item: "Ghommal's hilt 6" },
  { name: msg("Pets"), note: msg("the moment one follows you out"), item: "Olmlet" },
  { name: msg("Levels & quests"), note: msg("milestones, announced if you like"), item: "Quest point cape" },
  { name: msg("Diaries"), note: msg("each tier as it completes"), item: "Achievement diary cape" },
  { name: msg("Deaths"), note: msg("optional, with your clan\u2019s own messages"), item: "Skull" },
];

const DISCORD_POINTS = [
  {
    title: msg("A channel for everything"),
    body: msg("Send drops, personal bests, collection logs and pets to separate channels, or keep it all in one."),
  },
  {
    title: msg("Your threshold, your rules"),
    body: msg("Announce every drop or only the big ones. You can ask for a screenshot too."),
  },
  {
    title: msg("Boards that update themselves"),
    body: msg("Lootboards and event standings are posted once, then edited in place. Your channel stays tidy."),
  },
];

const STEPS: { title: string; body: string; href: Route; link: string }[] = [
  {
    title: msg("Install the plugin"),
    body: msg("Find DropTracker on the RuneLite Plugin Hub. Tracking starts right away, no account needed."),
    href: "/docs/runelite-plugin" as Route,
    link: msg("Plugin guide"),
  },
  {
    title: msg("Link your account"),
    body: msg("Sign in with Discord and claim your RuneScape names to unlock your profile, badges and notifications."),
    href: "/docs/link-account" as Route,
    link: msg("Linking guide"),
  },
  {
    title: msg("Bring your clan"),
    body: msg("Create a group for a shared lootboard, clan leaderboards, Discord announcements and events."),
    href: "/docs/create-group" as Route,
    link: msg("Group setup"),
  },
];

export default async function F5Page() {
  const t = await getT();
  const earlyAccess = homeAudience(process.env.HOMEPAGE_AUDIENCE) === "subscribers";
  const nowDate = new Date();
  const renderedAt = Math.floor(nowDate.getTime() / 1000);
  const month = monthName(nowDate, intlLocale(t.locale));

  const board = (period: string, kind: "players" | "clans") =>
    (kind === "players"
      ? api.playerLeaderboard({ scope: "global", limit: BOARD_ROWS, period })
      : api.groupLeaderboard({ limit: BOARD_ROWS, period })
    ).catch(() => null);

  const day = resolvePeriod("day");
  const week = resolvePeriod("week");
  const thisMonth = resolvePeriod("month");

  const feedPromise = api.recentFeed().catch(() => []);

  // The Discord preview's first announcement, stats included, so it paints
  // complete instead of fetching on mount.
  const announcedPromise = feedPromise.then(async (history) => {
    const latest = notableDrops(history, 1)[0] ?? null;
    if (!latest || latest.playerId === null) return { latest, card: null };
    const card = await within(api.player(latest.playerId).then(toPlayerCard), 2_500);
    return { latest, card };
  });

  const [
    dayPlayers,
    dayClans,
    weekPlayers,
    weekClans,
    monthPlayers,
    monthClans,
    feed,
    status,
    announced,
    supporters,
    events,
    bossTotals,
  ] = await Promise.all([
      board(day, "players"),
      board(day, "clans"),
      board(week, "players"),
      board(week, "clans"),
      board(thisMonth, "players"),
      board(thisMonth, "clans"),
      feedPromise,
      api.statusSummary({ revalidate: 30 }).catch(() => null),
      announcedPromise,
      api.supporters().catch(() => ({ groups: [], players: [] })),
      api.events({ status: "active" }).catch(() => []),
      // Every boss's month figures in one request (ranks the stage and the heat list).
      within(api.platformBosses(), 4_000),
    ]);

  const boards: BoardSet = {
    day: { players: toBoard(dayPlayers), clans: toBoard(dayClans) },
    week: { players: toBoard(weekPlayers), clans: toBoard(weekClans) },
    month: { players: toBoard(monthPlayers), clans: toBoard(monthClans) },
  };

  const feedItems: FeedItem[] = feed
    .map((e) => toFeedItem(e.type, e.data, 0))
    .filter((item): item is FeedItem => item !== null && item.ts > 0)
    .sort((a, b) => b.ts - a.ts);

  const pulse = toPlatformPulse(status);
  const running = liveEvents(events, renderedAt, 3);
  const hasSupporters = supporters.groups.length > 0 || supporters.players.length > 0;

  const lootboards: LootboardChoice[] = [
    {
      groupId: GLOBAL_GROUP_ID,
      label: t("All players"),
      detail: t("every tracked account\u2019s {month} on one board", { month }),
    },
    ...boards.month.clans.rows.slice(0, 3).map((clan) => ({
      groupId: clan.id,
      label: clan.name,
      detail: t("#{rank} clan this month", { rank: clan.rank }),
    })),
  ];

  // The drop the "what you get" section follows from the kill to Discord: the
  // newest notable one we have a model for, else the game's most famous bow.
  const showcaseDrop = notableDrops(feed, 20)
    .map((drop) => ({ drop, item: findItem(drop.itemId, drop.itemName) }))
    .find((x) => x.item !== null);
  const showcaseItem = showcaseDrop?.item ?? findItem(null, "Twisted bow");
  const tracked = TRACKED.map((entry) => ({ ...entry, model: findItem(null, entry.item) }));

  /* --- The stage line-up: every modelled boss, richest this month first.
         A boss fought in several forms (The Nightmare / Phosani's) is tracked
         under each form's own id; its figure is the sum. Bosses nobody has
         looted this month keep the catalogue's order after the ranked ones.
         If the totals cannot be read, nothing is ranked and the catalogue's
         order stands. */
  const lootByNpc = new Map((bossTotals?.bosses ?? []).map((b) => [b.npc_id, b]));
  const figures = BOSSES.map((boss) =>
    sumForms(
      boss.forms.map((f) => {
        const row = lootByNpc.get(f.site.id);
        return row
          ? { month: { loot: { value: row.loot.value }, drop_count: row.drops, unique_players: row.players } }
          : null;
      }),
    ),
  );
  const order = rankBosses(BOSSES, figures);
  const lineup: StageBoss[] = order.map(({ boss, month, rank }) =>
    rank !== null ? stageBoss(boss, month, rank) : stageBoss(boss),
  );
  const ranked = order.filter((o) => o.rank !== null);
  const rankedBosses = ranked.length;
  const heat = ranked.slice(0, 5);
  const heatMax = heat[0]?.month.loot || 1;

  /* --- The armoury: fresh notable drops we have a model for, then the classics. */
  const cards: ArmouryItem[] = [];
  const shelved = new Set<string>();
  for (const drop of notableDrops(feed, 20)) {
    const item = findItem(drop.itemId, drop.itemName);
    if (!item || shelved.has(item.slug)) continue;
    shelved.add(item.slug);
    cards.push({
      ...item,
      kind: item.creature ? "model" : undefined,
      href: entityPath("items", item.itemId, item.name),
      caption: `${drop.playerName}${drop.npcName ? ` · ${drop.npcName}` : ""}`,
      value: `${formatGp(drop.value)} gp`,
      live: true,
    });
  }
  const liveCards = cards.length;
  for (const pick of ARMOURY) {
    if (cards.length >= ARMOURY_CARDS) break;
    if (shelved.has(pick.slug)) continue;
    shelved.add(pick.slug);
    cards.push({
      slug: pick.slug,
      file: pick.file,
      kind: pick.creature ? "model" : undefined,
      name: pick.name,
      itemId: pick.itemId,
      href: entityPath("items", pick.itemId, pick.name),
      caption: pick.source,
    });
  }
  cards.length = Math.min(cards.length, ARMOURY_CARDS);

  /* --- Champions: real characters. The month's leaders first, then whoever the
         feed is talking about; only players who have uploaded a model qualify. */
  const candidates: { id: number; name: string; why: string }[] = [];
  const seenPlayers = new Set<number>();
  const consider = (id: number | null, name: string, why: string) => {
    if (id === null || seenPlayers.has(id)) return;
    seenPlayers.add(id);
    candidates.push({ id, name, why });
  };
  for (const row of boards.month.players.rows.slice(0, 10)) {
    consider(row.id, row.name, t("#{rank} looter in {month} · {value} gp", { rank: row.rank, month, value: formatGp(row.value) }));
  }
  for (const event of feed) {
    const data = event.data;
    const id = typeof data.player_id === "number" && data.player_id > 0 ? data.player_id : null;
    const name = typeof data.player_name === "string" ? data.player_name : "";
    if (event.type === "drop" && typeof data.item_name === "string") {
      consider(id, name, t("Landed {item}", { item: data.item_name }));
    } else if (event.type === "personal_best" && typeof data.npc_name === "string") {
      consider(id, name, t("Personal best at {npc}", { npc: data.npc_name }));
    }
  }
  const champions: Champion[] = (
    await Promise.all(
      candidates.slice(0, CHAMPION_LOOKUPS).map(async (c): Promise<Champion | null> => {
        const profile = await within(api.player(c.id), 2_500);
        if (!profile?.model_fingerprint || !FINGERPRINT.test(profile.model_fingerprint)) return null;
        return {
          id: c.id,
          name: profile.name ?? c.name,
          why: c.why,
          href: entityPath("players", c.id, profile.name ?? c.name),
          fingerprint: profile.model_fingerprint,
          hasPet: Boolean(profile.model_has_pet),
        };
      }),
    )
  )
    .filter((c): c is Champion => c !== null)
    .slice(0, CHAMPIONS);

  return (
    <>
      <ServerResync everySeconds={RESYNC_SECONDS} />
      <RevealOnScroll />
      {/* Only while the page is limited to early viewers; nothing once public. */}
      {earlyAccess && <HomePreviewNote on="new" />}
      <AuthErrorBanner className="my-4" />

      {/* --- The month's total, as the page's headline figure -------------------- */}
      <div className="f5-topline hp-bleed">
        <div className="hp-shell">
          <Suspense fallback={<OdometerSkeleton />}>
            <HeroOdometer month={month} />
          </Suspense>
        </div>
        <BotCard status={status} />
      </div>

      {/* --- Hero: a boss on stage, and the pitch ------------------------------ */}
      <section className="f5-hero hp-bleed" aria-labelledby="f5-title">
        <BossStage bosses={lineup} month={month} />

        <div className="hp-shell f5-hero-shell">
          <div className="f5-copy">
            <div className="f5-copy-meta">
              <LivePill />
              {pulse && pulse.playersOnline !== null && (
                <span className="f5-online">
                  {rich(
                    t,
                    "<b>{count}</b> players online ({window})",
                    { b: (c) => <b>{c}</b> },
                    { count: formatCount(pulse.playersOnline), window: t(ONLINE_WINDOW_LABEL) },
                  )}
                </span>
              )}
            </div>
            <h1 id="f5-title">
              {rich(t, "Every drop,<br/><em>the moment it lands.</em>", {
                br: () => <br />,
                em: (c) => <em>{c}</em>,
              })}
            </h1>
            <p className="f5-lede">
              {t(
                "DropTracker is the all-in-one loot and achievement tracker for Old School RuneScape. One RuneLite plugin feeds real-time Discord notifications, live leaderboards and clan events.",
              )}
            </p>
            <div className="f5-search">
              <HeroSearch />
            </div>
            <div className="hp-cta">
              <Link className="hp-btn hp-btn-primary" href="/docs/getting-started">
                {t("Get started")}
              </Link>
              <Link className="hp-btn" href="/leaderboards">
                {t("View leaderboards")}
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* --- Right now: fresh drops as models, then the feed and the boards ----- */}
      <section className="hp-section" aria-labelledby="f5-now">
        <header className="hp-section-head" data-reveal>
          <p className="hp-kicker">{t("Happening now")}</p>
          <h2 id="f5-now">{t("This page is live.")}</h2>
          <p>
            {liveCards > 0
              ? t("These are the newest 10M+ drops tracked on DropTracker, as the items themselves.")
              : t("The items every clan channel waits for.")}{" "}
            {t("The feed and leaderboards beneath update as drops come in. No refresh needed.")}
          </p>
        </header>

        <div data-reveal>
          <Armoury items={cards} />
        </div>

        <div className="hp-grid hp-grid-now f5-gap" data-reveal>
          <LiveFeed seed={feedItems} renderedAt={renderedAt} />
          <Leaderboard boards={boards} />
        </div>
      </section>

      {/* --- What you get: one drop, followed from the kill to Discord ---------- */}
      <section className="hp-section" aria-labelledby="f5-product">
        <header className="hp-section-head" data-reveal>
          <p className="hp-kicker">{t("What you get")}</p>
          <h2 id="f5-product">{t("Install one plugin. The rest happens by itself.")}</h2>
          <p>
            {t(
              "No forms to fill in and no screenshots to paste. The plugin spots your drop, we value and verify it, and everything updates within seconds.",
            )}
          </p>
        </header>

        <ModelViews
          className="hp-grid hp-grid-product"
          watch={[showcaseItem?.slug, ...tracked.map((entry) => entry.model?.slug)].join(",")}
        >
          <div className="hp-stack">
            <ol className="f5-flow" data-reveal>
              <li className="f5-flow-step">
                <span className="f5-flow-n">1</span>
                <div className="f5-flow-body">
                  <h3>{t("The drop lands in game")}</h3>
                  {showcaseItem && (
                    <Link
                      href={entityPath("items", showcaseItem.itemId, showcaseItem.name)}
                      className="f5-drop"
                      data-hover
                    >
                      <span
                        className="f5-drop-view"
                        data-item={`drop-${showcaseItem.slug}`}
                        data-file={showcaseItem.file}
                        data-kind={showcaseItem.creature ? "model" : undefined}
                      >
                        <img src={`/img/itemdb/${showcaseItem.itemId}.png`} alt="" width={36} height={32} />
                      </span>
                      <span className="f5-drop-text">
                        <b>{showcaseItem.name}</b>
                        {showcaseDrop ? (
                          <>
                            <span>
                              {showcaseDrop.drop.playerName}
                              {showcaseDrop.drop.npcName && ` · ${showcaseDrop.drop.npcName}`}
                            </span>
                            <em>{formatGp(showcaseDrop.drop.value)} gp</em>
                          </>
                        ) : (
                          <span>{t("The plugin sees it the moment it hits the floor.")}</span>
                        )}
                      </span>
                    </Link>
                  )}
                </div>
              </li>
              <li className="f5-flow-step">
                <span className="f5-flow-n">2</span>
                <div className="f5-flow-body">
                  <h3>{t("We value and verify it")}</h3>
                  <p>
                    {t(
                      "Priced at the live Grand Exchange rate. Anything over 1M is checked against the OSRS Wiki to confirm it can really come from that source.",
                    )}
                  </p>
                </div>
              </li>
              <li className="f5-flow-step">
                <span className="f5-flow-n">3</span>
                <div className="f5-flow-body">
                  <h3>{t("Your Discord hears about it")}</h3>
                  <DiscordPreview seed={announced.latest} seedCard={announced.card} month={month} />
                </div>
              </li>
            </ol>

            <ul className="hp-points" data-reveal>
              {DISCORD_POINTS.map((point) => (
                <li key={point.title}>
                  <b>{t(point.title)}</b>
                  <span>{t(point.body)}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="hp-stack">
            <section className="hp-panel" aria-labelledby="f5-tracked-title" data-reveal>
              <header className="hp-panel-head">
                <h3 id="f5-tracked-title">{t("Everything your account does")}</h3>
              </header>
              <ul className="f5-tracked">
                {tracked.map((entry) => (
                  <li key={entry.name} data-hover>
                    <span
                      className="f5-tracked-view"
                      data-item={entry.model ? `tracked-${entry.model.slug}` : undefined}
                      data-file={entry.model?.file}
                      data-kind={entry.model?.creature ? "model" : undefined}
                    >
                      {entry.model && (
                        <img src={`/img/itemdb/${entry.model.itemId}.png`} alt="" width={36} height={32} loading="lazy" />
                      )}
                    </span>
                    <b>{t(entry.name)}</b>
                    <span>{t(entry.note)}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="hp-panel" aria-labelledby="f5-events-title" data-reveal>
              <header className="hp-panel-head">
                <h3 id="f5-events-title">{t("Events that score themselves")}</h3>
                <span className="hp-stream" data-state={running.length > 0 ? "open" : undefined}>
                  {running.length > 0 && <i aria-hidden />}
                  {running.length > 0
                    ? t("{count} public, running now", { count: running.length })
                    : t("none public right now")}
                </span>
              </header>

              {running.length > 0 ? (
                <ul className="hp-events">
                  {running.map((event) => {
                    const left = event.ends_at ? formatCountdown(event.ends_at, renderedAt) : null;
                    return (
                      <li key={event.id}>
                        <Link href={`/events/${event.id}` as Route} className="hp-link">
                          <b>{event.name}</b>
                        </Link>
                        <span>
                          {t(EVENT_KIND_LABEL[event.kind])}
                          {left && ` · ${t("{left} left", { left })}`}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              ) : null}

              <p className="hp-panel-note">
                {t(
                  "Bingo, board-game races, loot sweeps and Skill or Boss of the Week, with teams, sign-ups and prize pots built in. Tiles complete automatically from your submissions, so nobody needs a spreadsheet.",
                )}{" "}
                <Link href="/events" className="hp-link">
                  {t("Browse events →")}
                </Link>
              </p>
            </section>
          </div>
        </ModelViews>
      </section>

      {/* --- The month so far ---------------------------------------------------- */}
      <section className="hp-section" aria-labelledby="f5-month">
        <header className="hp-section-head" data-reveal>
          <p className="hp-kicker">{t("{month} so far", { month })}</p>
          <h2 id="f5-month">{t("Where the loot is coming from.")}</h2>
          <p>
            {t(
              "Totals reset on the 1st of every month. These are the bosses paying out the most so far, and the lootboards being drawn from it all.",
            )}
          </p>
        </header>

        <div className="hp-grid hp-grid-month">
          <div className="hp-stack">
            <section className="hp-panel" aria-labelledby="f5-heat-title" data-reveal>
              <header className="hp-panel-head">
                <h3 id="f5-heat-title">{t("Richest bosses this month")}</h3>
                <span className="hp-stream">{t("all tracked accounts")}</span>
              </header>
              {heat.length > 0 ? (
                <ol className="hp-heat f5-heat">
                  {heat.map(({ boss, month: figures }, i) => (
                    <li key={boss.slug} className="hp-heat-row">
                      <img src={`${ASSET_BASE}/thumbs/${boss.slug}.png`} alt="" width={56} height={56} loading="lazy" />
                      <div className="hp-heat-body">
                        <div className="hp-heat-line">
                          <Link
                            href={entityPath("npcs", boss.forms[0]!.site.id, boss.forms[0]!.site.name)}
                            className="hp-link"
                          >
                            <b>{boss.title}</b>
                          </Link>
                          <span className="hp-heat-value">{formatGp(figures.loot)}</span>
                        </div>
                        <div className="hp-heat-track" aria-hidden>
                          <i
                            style={{
                              width: `${Math.max(4, (figures.loot / heatMax) * 100)}%`,
                              animationDelay: `${i * 90}ms`,
                            }}
                          />
                        </div>
                        <span className="hp-heat-sub">
                          {t("{drops} drops · {players} players", {
                            drops: formatCount(figures.drops),
                            players: formatCount(figures.players),
                          })}
                        </span>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="hp-empty">{t("Boss totals are being tallied. Check back in a minute.")}</p>
              )}
            </section>

            <div data-reveal>
              <SessionPulse />
            </div>
          </div>

          <section className="hp-panel" aria-labelledby="f5-board-title" data-reveal>
            <header className="hp-panel-head">
              <h3 id="f5-board-title">Lootboards</h3>
              <span className="hp-stream">{t("redrawn every few minutes")}</span>
            </header>
            <LiveLootboard choices={lootboards} renderedAt={renderedAt} />
            <p className="hp-panel-note">
              {t(
                "A lootboard is your clan\u2019s month in one image: top looters, best items and the latest drops. We keep it up to date in a Discord channel of your choice.",
              )}
            </p>
          </section>
        </div>
      </section>

      {/* --- Champions --------------------------------------------------------- */}
      {champions.length > 0 && (
        <section className="hp-section" aria-labelledby="f5-champions">
          <header className="hp-section-head" data-reveal>
            <p className="hp-kicker">{t("On the boards")}</p>
            <h2 id="f5-champions">{t("Real players, in what they are wearing right now.")}</h2>
            <p>
              {t(
                "The plugin can upload your character as you play, so your profile shows the gear you actually got the drop in.",
              )}
            </p>
          </header>
          <div data-reveal>
            <Champions champions={champions} />
          </div>
        </section>
      )}

      {/* --- By the numbers ---------------------------------------------------- */}
      <section className="hp-band" aria-label={t("DropTracker by the numbers")} data-reveal>
        {/* dt before dd, as a <dl> requires — the stylesheet puts the figure on top. */}
        <dl className="hp-figures">
          {pulse && (
            <div>
              <dt>{rich(t, "submissions processed <span>in the last 24 hours</span>", { span: (c) => <span>{c}</span> })}</dt>
              <dd>
                <CountUp value={pulse.processed24h} formatted={formatCount(pulse.processed24h)} />
              </dd>
            </div>
          )}
          <div>
            <dt>{rich(t, "bosses on the board <span>with loot in {month}</span>", { span: (c) => <span>{c}</span> }, { month })}</dt>
            <dd>
              <CountUp value={rankedBosses} formatted={formatCount(rankedBosses)} />
            </dd>
          </div>
          <div>
            <dt>{rich(t, "players ranked <span>in {month}</span>", { span: (c) => <span>{c}</span> }, { month })}</dt>
            <dd>
              <CountUp value={boards.month.players.ranked} formatted={formatCount(boards.month.players.ranked)} />
            </dd>
          </div>
          <div>
            <dt>{rich(t, "clans competing <span>in {month}</span>", { span: (c) => <span>{c}</span> }, { month })}</dt>
            <dd>
              <CountUp value={boards.month.clans.ranked} formatted={formatCount(boards.month.clans.ranked)} />
            </dd>
          </div>
        </dl>
      </section>

      {/* --- Get started ------------------------------------------------------- */}
      <section className="hp-section" aria-labelledby="f5-start">
        <header className="hp-section-head" data-reveal>
          <p className="hp-kicker">{t("Get started")}</p>
          <h2 id="f5-start">{t("From install to your first tracked drop in minutes.")}</h2>
        </header>

        <ol className="hp-steps" data-reveal>
          {STEPS.map((step, i) => (
            <li key={step.title}>
              <span className="hp-step-n" aria-hidden>
                {i + 1}
              </span>
              <h3>{t(step.title)}</h3>
              <p>{t(step.body)}</p>
              <Link href={step.href} className="hp-more">
                {t(step.link)} →
              </Link>
            </li>
          ))}
        </ol>
      </section>

      {/* --- Supporters: the thank-you, and the ask ----------------------------- */}
      <section className="hp-section" aria-labelledby="f5-supporters">
        <header className="hp-section-head" data-reveal>
          <p className="hp-kicker">{t("Thank you")}</p>
          <h2 id="f5-supporters">{t("Kept running by the people who use it.")}</h2>
          <p>
            {hasSupporters && `${t("DropTracker is funded by the clans and players below.")} `}
            {t("A subscription keeps the servers running and unlocks premium features for your whole clan.")}
          </p>
          <div className="hp-cta">
            <Link className="hp-btn hp-btn-primary" href="/premium">
              {t("Become a supporter")}
            </Link>
          </div>
        </header>

        {supporters.groups.length > 0 && (
          <ul className="hp-supporters" data-reveal>
            {supporters.groups.map((g) => (
              <li key={g.id}>
                <EntityChip
                  href={entityPath("groups", g.id, g.name)}
                  name={g.name}
                  subtitle={`${g.tier_name} · ${t.plural(g.member_count, "{count} member", "{count} members", {
                    count: formatCount(g.member_count),
                  })}`}
                  flair={g.flair?.style}
                  flairTitle={g.flair?.tier_name ?? g.tier_name}
                />
              </li>
            ))}
          </ul>
        )}

        {supporters.players.length > 0 && (
          <ul className="hp-supporters" data-compact="true" data-reveal>
            {supporters.players.map((p) => (
              <li key={p.user_id}>
                <EntityChip
                  href={entityPath("players", p.player_id, p.name)}
                  name={p.name}
                  size="sm"
                  playerId={p.player_id}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* --- Close: status + call to action ------------------------------------- */}
      <section className="hp-close" aria-labelledby="f5-close-title" data-reveal>
        <div>
          <h2 id="f5-close-title">{t("Your next drop could be on this page.")}</h2>
          <p>
            {t(
              "Install the plugin and you are tracked from the first kill. Sign in with Discord to claim your account, then bring your clan along.",
            )}
          </p>
          <div className="hp-cta">
            <Link className="hp-btn hp-btn-primary" href="/docs/getting-started">
              {t("Get started")}
            </Link>
            <a className="hp-btn" href="/discord">
              {t("Join the Discord")}
            </a>
          </div>
        </div>

        {pulse && (
          <p className="hp-status" data-state={pulse.state}>
            <i aria-hidden />
            <b>
              {pulse.state === "operational"
                ? t("All systems operational")
                : pulse.state === "degraded"
                  ? t("Running degraded")
                  : t("Intake is offline")}
            </b>
            <span>
              {t("{count} submissions in the last 30 minutes", { count: formatCount(pulse.processed30m) })}
              {pulse.openIssues > 0 &&
                ` · ${t.plural(pulse.openIssues, "{count} known issue", "{count} known issues")}`}
            </span>
          </p>
        )}
      </section>
    </>
  );
}
