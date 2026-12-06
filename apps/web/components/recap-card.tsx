import {
  RECAP_ACCENTS,
  RECAP_STANDOUTS,
  type Recap,
  type RecapAccent,
  type RecapDesign,
} from "@droptracker/api-types";
import { formatGp } from "@/lib/format";
import { ACTIVITY_WEIGHT, primeDayOf, primeHourOf } from "@/lib/recap-prime-time";
import { RECAP_CARD_CSS } from "./recap-card.styles";
import { rankPlaque } from "@/lib/recap-rank";
import { EmbedImg } from "@/components/entity-link";
import { metricIconUrl, metricLabel } from "@/lib/osrs-metrics";
import { msg, type Translator } from "@/lib/i18n";
import { makeTranslator } from "@/lib/i18n/core";

// i18n-area: groups
// Not a client component (server pages render it too), so it can't call a
// `useT` hook: callers pass `t`, and without one the card renders in English.
const ENGLISH: Translator = makeTranslator("en", null);

/**
 * The recap poster — one component rendered in two places:
 *
 *   /groups/{id}/recap/{period}                  the permanent public page
 *   /recap-image/{scope}/{id}/{period}           the chrome-less screenshot route
 *
 * Sharing it is the point: the PNG posted to Discord is pixel-identical to the
 * page the link opens, so the image can never drift from the artifact it
 * advertises. Same reason /board-image mounts the real board components.
 *
 * It is built as an **artifact, not a page**: a fixed-proportion framed poster
 * with its own frozen palette (see recap-card.styles.ts), because most people will
 * only ever meet it as a 550px-wide image in a Discord channel. Everything is
 * sized off a single `--u` unit so the page renders the identical composition at
 * whatever width it's given — `fluid` turns that on for the public page, and the
 * capture route pins it to 1100px.
 *
 * The governing content rule everywhere below is **omit, never zero**. Several
 * sources only started being captured partway through the tracked history (pets
 * from 2026-01, quests from 2026-02, deaths from 2026-07, diaries not yet), and
 * the NPC rollup had a 202509-202606 hole. A card that prints "0 pets" states a
 * falsehood about the player rather than a fact about our pipeline — and one
 * number a reader can disprove discredits every number beside it. So sections,
 * stat plaques and milestones are all *dropped* when their source is empty and
 * the layout closes over the gap, rather than rendering a zero.
 */

/**
 * The poster's width in design units — `width: calc(var(--u) * 68.75)` in
 * recap-card.styles.ts, i.e. 1100px at the default `--u: 16px`. A fixed-width
 * render must derive `--u` from this, or it sizes a 1100px composition into a
 * narrower box and the hero plaques overflow the frame.
 */
const CARD_UNITS = 68.75;

const PERIOD_MONTHS = [
  msg("January"), msg("February"), msg("March"), msg("April"), msg("May"), msg("June"),
  msg("July"), msg("August"), msg("September"), msg("October"), msg("November"), msg("December"),
];

const MONTHS_SHORT = [
  msg("Jan"), msg("Feb"), msg("Mar"), msg("Apr"), msg("May"), msg("Jun"),
  msg("Jul"), msg("Aug"), msg("Sep"), msg("Oct"), msg("Nov"), msg("Dec"),
];

/** The prime-time hint for each weekday, Monday first. */
const PRIME_DAY_HINTS = [
  msg("most active · Mondays"),
  msg("most active · Tuesdays"),
  msg("most active · Wednesdays"),
  msg("most active · Thursdays"),
  msg("most active · Fridays"),
  msg("most active · Saturdays"),
  msg("most active · Sundays"),
];

export function formatPeriod(period: string, t: Translator = ENGLISH): string {
  if (period.length === 4) return period;
  const [year, month] = period.split("-");
  const name = PERIOD_MONTHS[Number(month) - 1];
  return name ? `${t(name)} ${year}` : period;
}

/** "2025-06" → "May" — the month a delta is measured against. */
function previousMonthName(period: string): string | null {
  if (period.length !== 7) return null;
  const month = Number(period.split("-")[1]);
  if (!Number.isFinite(month)) return null;
  return PERIOD_MONTHS[(month + 10) % 12] ?? null;
}

/**
 * "2026-07-29T18:46:13" → "29 Jul 2026", read straight off the string.
 *
 * Snapshot and drop timestamps are stored naive (no offset), and
 * `new Date("...T18:46:13")` is specified to interpret that as *local* time — so
 * going through Date would silently shift the printed day by one wherever the
 * rendering process isn't on UTC, and the page and the PNG could disagree.
 */
function formatIsoDay(iso: string, withYear = false, t: Translator = ENGLISH): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return null;
  const short = MONTHS_SHORT[Number(m[2]) - 1];
  if (!short) return null;
  const month = t(short);
  return withYear ? `${Number(m[3])} ${month} ${m[1]}` : `${Number(m[3])} ${month}`;
}

const ACHIEVEMENT_LABELS: Record<string, string> = {
  pbs: msg("Personal bests"),
  clog_slots: msg("Log slots"),
  cas: msg("Combat achievements"),
  pets: msg("Pets"),
  quests: msg("Quests"),
  diaries: msg("Diaries"),
  deaths: msg("Deaths"),
  slayer_tasks: msg("Slayer tasks"),
  pvp_kills: msg("PvP kills"),
};

const SUPERLATIVE_LABELS: Record<string, string> = {
  most_pbs: msg("Most personal bests"),
  most_clog_slots: msg("Most log slots"),
  most_cas: msg("Most combat achv."),
  most_pets: msg("Most pets"),
  most_deaths: msg("Most deaths"),
};

/* ── small presentational pieces ─────────────────────────────────────────── */

/** Ornamental diamond-flanked rule. */
function Ornament() {
  return (
    <div className="dtrc-orn" aria-hidden>
      <i />
      <b />
      <i />
    </div>
  );
}

function PanelTitle({ children }: { children: React.ReactNode }) {
  return (
    <div className="dtrc-ptitle">
      <span>{children}</span>
      <i aria-hidden />
    </div>
  );
}

/**
 * `grow` marks a panel whose content can absorb vertical slack — a row list
 * spreads its rows out and still looks deliberate, where a grid of milestone
 * tiles stretched to fill 400px does not. Only these are allowed to stretch to
 * square off a column.
 */
function Panel({
  title,
  grow = false,
  children,
}: {
  title: string;
  grow?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className={`dtrc-panel${grow ? " dtrc-panel-grow" : ""}`}>
      <PanelTitle>{title}</PanelTitle>
      {children}
    </section>
  );
}

/**
 * Plain <img> rather than `ItemDbIcon`: the poster is captured by headless
 * chromium, which blocks on outstanding images, so nothing here may be
 * `loading="lazy"`. Height-constrained with auto width because item sprites
 * aren't square (36×32) and squashing them to a box is visible at this size.
 */
function ItemSprite({ id, className }: { id: number | null | undefined; className?: string }) {
  if (id == null) return null;
  return <img src={`/img/itemdb/${id}.png`} alt="" className={className} />;
}

/**
 * Who received an item, when that can be said honestly.
 *
 * Three states, and the distinction is the whole point:
 *
 *   sole receiver     → the name. "Buzzyn" got the Imbued heart.
 *   shared           → "Buzzyn +10" — they got the most of it by value, but not
 *                      all of it, and the suffix says so rather than implying
 *                      otherwise.
 *   unattributable   → nothing at all. Player cards strip attribution (every
 *                      item was the subject's), and the annual fold drops it when
 *                      two months disagree on who got a thing.
 *
 * Rendering nothing is a deliberate outcome, not a fallback: the clanmates
 * reading this card know who got what, and a name they can disprove costs more
 * than a blank line. Same reasoning as the omit-never-zero rule above.
 */
function ReceiverLine({
  entry,
  hidden,
}: {
  entry: Recap["top_items"][number];
  hidden?: ReadonlySet<number>;
}) {
  if (!entry.receiver) return null;
  // A member the clan hid from its card (alts, staff) keeps their item but
  // loses the name, the same "say nothing" outcome as an unattributable item.
  if (hidden?.has(entry.receiver.player_id)) return null;
  const shared = (entry.receivers ?? 1) > 1;
  return (
    <span className="dtrc-slot-who">
      <b>{entry.receiver.name}</b>
      {shared ? ` +${(entry.receivers ?? 1) - 1}` : null}
    </span>
  );
}

function MiniStat({
  t,
  label,
  value,
  hint,
  delta,
  deltaVs,
}: {
  t: Translator;
  label: string;
  value: string;
  hint?: string;
  /** Percent movement against the previous period. Null renders no chip. */
  delta?: number | null;
  deltaVs?: string;
}) {
  return (
    <div className="dtrc-plaque dtrc-mini">
      <div className="dtrc-lbl">{label}</div>
      <div className="dtrc-mini-num">{value}</div>
      {delta !== null && delta !== undefined ? (
        <div className={`dtrc-chip ${delta >= 0 ? "dtrc-chip-up" : "dtrc-chip-down"}`}>
          {delta >= 0 ? "▲" : "▼"} {t("{pct}% vs {period}", { pct: Math.abs(delta), period: deltaVs })}
        </div>
      ) : hint ? (
        <div className="dtrc-mini-hint">{hint}</div>
      ) : null}
    </div>
  );
}

/** Pre-web154a cards only carry `superlatives` (one leader, five categories). */
const LEGACY_STANDOUT_KEYS: Record<string, string> = {
  most_pbs: "pbs",
  most_clog_slots: "clog_slots",
  most_cas: "cas",
  most_pets: "pets",
  most_deaths: "deaths",
};

const STANDOUT_META: Record<string, { label: string; unit: string }> = Object.fromEntries(
  RECAP_STANDOUTS.map((s) => [s.key, { label: s.label, unit: s.unit }]),
);

function formatUnit(value: number, unit: string): string {
  if (unit === "gp") return formatGp(value);
  if (unit === "xp") return `${formatGp(value)} xp`;
  if (unit === "hours") return `${value.toLocaleString(undefined, { maximumFractionDigits: 1 })} h`;
  return value.toLocaleString();
}

type DesignedStandout = {
  key: string;
  label: string;
  unit: string;
  entries: { player_id: number; name: string | null; value: number; detail?: string | null }[];
};

/**
 * The standout rows a design asks for, in its order, from whatever the card
 * carries: the ranked `standouts` on cards from web154a on, else the five
 * single-leader `superlatives` older cards have. Hidden members drop out and
 * the next member moves up.
 */
function designedStandouts(
  recap: Recap,
  design: RecapDesign,
  hidden: ReadonlySet<number>,
): DesignedStandout[] {
  const available = new Map<string, DesignedStandout>();
  for (const category of recap.standouts?.categories ?? []) {
    available.set(category.key, {
      key: category.key,
      label: category.label,
      unit: category.unit,
      entries: category.entries.map((e) => ({
        player_id: e.player_id,
        name: e.name ?? null,
        value: e.value,
        detail: e.detail,
      })),
    });
  }
  if (!recap.standouts) {
    for (const [legacy, value] of Object.entries(recap.superlatives ?? {})) {
      const key = LEGACY_STANDOUT_KEYS[legacy];
      if (!key || !value || value.count <= 0) continue;
      const meta = STANDOUT_META[key];
      available.set(key, {
        key,
        label: meta?.label ?? key,
        unit: meta?.unit ?? "count",
        entries: [{ player_id: value.player_id, name: value.name, value: value.count }],
      });
    }
  }
  const depth = Math.max(1, Math.min(3, design.standouts_depth || 1));
  return design.standouts
    .map((key) => available.get(key))
    .filter((c): c is DesignedStandout => Boolean(c))
    .map((c) => ({ ...c, entries: c.entries.filter((e) => !hidden.has(e.player_id)).slice(0, depth) }))
    .filter((c) => c.entries.length > 0 && c.entries[0]!.value > 0);
}

function countOf(design: RecapDesign | null, key: string, fallback: number): number {
  const n = design?.counts?.[key];
  return typeof n === "number" && n > 0 ? n : fallback;
}

/* ── the poster ──────────────────────────────────────────────────────────── */

export function RecapCard({
  recap,
  width,
  fluid = false,
  layout = "auto",
  design = null,
  t = ENGLISH,
}: {
  recap: Recap;
  /** Explicit CSS width. Omit on the capture route, which sizes its wrapper. */
  width?: number;
  /** Scale to the parent's width (public page) instead of a fixed 1100px. */
  fluid?: boolean;
  /**
   * Force a body shape instead of letting the data pick one (see the
   * composition note below). Only for side-by-side previews of the same period
   * — `?layout=` on the capture route. Production leaves this `auto`.
   */
  layout?: "auto" | "stacked" | "columns";
  /**
   * The clan's recap design (web154a): which panels show, in what order and
   * column, list sizes, standouts, accent and an optional message. Omitted or
   * null draws the card exactly as it was before designs existed, which is
   * also what every player card and annual fold gets.
   */
  design?: RecapDesign | null;
  /** The page's translator; omitted (the capture route, mini-sites) = English. */
  t?: Translator;
}) {
  const { totals, rank, subject } = recap;
  const hidden: ReadonlySet<number> = new Set(design?.hidden_players ?? []);
  const isGroup = recap.scope === "group";
  const plaque = rankPlaque(rank, isGroup, t);
  const isAnnual = recap.period.length === 4;
  const loot = totals.loot ?? totals.loot_rollup ?? 0;

  // Month-over-month movement. Only shown when there IS a previous figure —
  // "+100%" against a zero baseline is noise, not a story.
  const prev = rank?.previous_loot ?? 0;
  const delta = prev > 0 ? Math.round(((loot - prev) / prev) * 100) : null;
  const prevMonth = previousMonthName(recap.period);
  const prevLabel = isAnnual ? t("previous year") : prevMonth ? t(prevMonth) : t("previous");

  // Efficient hours bossed, on the same terms as the loot figure: absent unless
  // it was harvested, and no movement chip without a real baseline to move from.
  const ehb = totals.ehb;
  const prevEhb = totals.previous_ehb ?? 0;
  const ehbDelta =
    ehb !== undefined && prevEhb > 0 ? Math.round(((ehb - prevEhb) / prevEhb) * 100) : null;

  // The clan's item floor, stated wherever it applies so a total that leaves out
  // runes and coins never reads as the clan's whole month.
  const floorNote = recap.item_floor
    ? t("Items worth {value}+ each", {
        value: formatGp(recap.item_floor).replace(/\.?0+([KMB])$/, "$1"),
      })
    : recap.item_floor_mixed
      ? t("Item minimum changed during the year")
      : null;

  const npcAvailable = recap.npc_data_available !== false && recap.top_npcs.length > 0;
  const items = recap.top_items.slice(0, countOf(design, "gallery", 10));

  // Zero counts are dropped here rather than in the sources — see the header.
  const achievements = Object.entries(recap.achievements ?? {}).filter(([, n]) => n > 0);
  const superlatives = Object.entries(recap.superlatives ?? {}).filter(
    ([, v]) => v && v.count > 0,
  );
  const members = isGroup
    ? (recap.top_members ?? [])
        .filter((m) => !hidden.has(m.player_id))
        .slice(0, countOf(design, "members", 5))
    : [];
  const byMonth = recap.by_month ?? [];
  const clans = isGroup ? [] : (subject?.groups ?? []);

  // When the subject actually plays, counted in active hours (see
  // `primeHourOf`). Omitted when the histograms predate that weighting or show
  // no repeated habit, rather than naming the hour of one lucky drop.
  const activityUsable = recap.activity?.weight === ACTIVITY_WEIGHT;
  const primeHour = activityUsable ? primeHourOf(recap.activity?.by_hour ?? []) : null;
  const primeDay =
    primeHour !== null ? primeDayOf(recap.activity?.by_weekday ?? []) : null;

  /* Stat plaques beside the hero figure. Built as a list so an unavailable one
     simply isn't there and the grid closes up. */
  const minis: React.ReactNode[] = [];
  const pickedHero = design?.hero_stats ?? [];
  if (pickedHero.length > 0) {
    // The clan chose its plaques. Each still only appears when there's a real
    // number behind it (omit, never zero).
    const ach = recap.achievements ?? {};
    const heroPlaque = (key: string): React.ReactNode => {
      switch (key) {
        case "drops":
          return totals.drops ? <MiniStat t={t} key={key} label={t("Drops")} value={totals.drops.toLocaleString()} /> : null;
        case "unique_items":
          return totals.unique_items ? (
            <MiniStat t={t} key={key} label={t("Unique items")} value={totals.unique_items.toLocaleString()} />
          ) : null;
        case "rank":
          return plaque ? <MiniStat t={t} key={key} label={plaque.label} value={plaque.value} hint={plaque.hint} /> : null;
        case "members":
          return totals.members_active ? (
            <MiniStat
              t={t}
              key={key}
              label={t("Members looting")}
              value={totals.members_active.toLocaleString()}
              hint={
                totals.members_total
                  ? t("of {total}", { total: totals.members_total.toLocaleString() })
                  : undefined
              }
            />
          ) : null;
        case "ehb":
          return ehb !== undefined && ehb > 0 ? (
            <MiniStat
              t={t}
              key={key}
              label={t("EHB gained")}
              value={ehb.toLocaleString(undefined, { maximumFractionDigits: 1 })}
              delta={ehbDelta}
              deltaVs={prevLabel}
              hint={t("efficient hours bossed")}
            />
          ) : null;
        case "ehp":
          return totals.ehp ? (
            <MiniStat t={t} key={key} label={t("EHP gained")} value={totals.ehp.toLocaleString(undefined, { maximumFractionDigits: 1 })} hint={t("efficient hours played")} />
          ) : null;
        case "xp":
          return totals.xp ? <MiniStat t={t} key={key} label={t("XP gained")} value={formatGp(totals.xp)} /> : null;
        case "levels":
          return totals.levels ? <MiniStat t={t} key={key} label={t("Levels gained")} value={totals.levels.toLocaleString()} /> : null;
        case "kills":
          return totals.kills ? <MiniStat t={t} key={key} label={t("Boss kills")} value={totals.kills.toLocaleString()} /> : null;
        case "prime_time":
          return primeHour !== null ? (
            <MiniStat
              t={t}
              key={key}
              label={t("Prime time")}
              value={`${String(primeHour).padStart(2, "0")}:00 UTC`}
              hint={
                primeDay !== null
                  ? t(PRIME_DAY_HINTS[primeDay] ?? "most active hour")
                  : t("most active hour")
              }
            />
          ) : null;
        case "sources":
          return totals.unique_npcs ? <MiniStat t={t} key={key} label={t("Sources")} value={totals.unique_npcs.toLocaleString()} /> : null;
        case "clog_slots":
        case "pets":
        case "pbs":
        case "cas": {
          const value = ach[key] ?? 0;
          return value > 0 ? <MiniStat t={t} key={key} label={t(ACHIEVEMENT_LABELS[key] ?? key)} value={value.toLocaleString()} /> : null;
        }
        default:
          return null;
      }
    };
    for (const key of pickedHero) {
      const node = heroPlaque(key);
      if (node) minis.push(node);
      if (minis.length >= 4) break;
    }
  } else {
  if (totals.drops) {
    minis.push(<MiniStat t={t} key="drops" label={t("Drops")} value={totals.drops.toLocaleString()} />);
  }
  if (totals.unique_items) {
    minis.push(
      <MiniStat t={t} key="uniq" label={t("Unique items")} value={totals.unique_items.toLocaleString()} />,
    );
  }
  if (plaque) {
    minis.push(<MiniStat t={t} key="rank" label={plaque.label} value={plaque.value} hint={plaque.hint} />);
  } else if (totals.members_active) {
    minis.push(
      <MiniStat
        t={t}
        key="members"
        label={t("Members looting")}
        value={totals.members_active.toLocaleString()}
        hint={
                totals.members_total
                  ? t("of {total}", { total: totals.members_total.toLocaleString() })
                  : undefined
              }
      />,
    );
  }
  if (recap.peak_month) {
    const month = Number(recap.peak_month.period.split("-")[1]);
    minis.push(
      <MiniStat
        t={t}
        key="peak"
        label={t("Best month")}
        value={MONTHS_SHORT[month - 1] ? t(MONTHS_SHORT[month - 1]!) : recap.peak_month.period}
        hint={formatGp(recap.peak_month.loot)}
      />,
    );
  }
  // Ahead of Prime time and Sources in the queue: hours bossed is a headline
  // number people compare month to month, where those two are flavour. Placed
  // after Best month so it can never push that unguarded tile into a 5th slot.
  if (ehb !== undefined && ehb > 0 && minis.length < 4) {
    minis.push(
      <MiniStat
        t={t}
        key="ehb"
        label={t("EHB gained")}
        value={ehb.toLocaleString(undefined, { maximumFractionDigits: 1 })}
        delta={ehbDelta}
        deltaVs={prevLabel}
        hint={t("efficient hours bossed")}
      />,
    );
  }
  if (primeHour !== null && minis.length < 4) {
    minis.push(
      <MiniStat
        t={t}
        key="prime"
        label={t("Prime time")}
        value={`${String(primeHour).padStart(2, "0")}:00 UTC`}
        hint={
                primeDay !== null
                  ? t(PRIME_DAY_HINTS[primeDay] ?? "most active hour")
                  : t("most active hour")
              }
      />,
    );
  }
  if (!totals.unique_items && totals.unique_npcs && minis.length < 4) {
    minis.push(
      <MiniStat t={t} key="npcs" label={t("Sources")} value={totals.unique_npcs.toLocaleString()} />,
    );
  }
  }

  /* ── panels ────────────────────────────────────────────────────────────── */
  const gallery =
    items.length > 0 ? (
      <Panel key="gallery" title={isAnnual ? t("Loot of the year") : t("Loot gallery")}>
        <div className="dtrc-gal">
          {items.map((item) => (
            <div className="dtrc-slot" key={item.item_id ?? item.name}>
              {item.quantity && item.quantity > 1 ? (
                <span className="dtrc-slot-q">&times;{item.quantity.toLocaleString()}</span>
              ) : null}
              <span className="dtrc-slot-img">
                <ItemSprite id={item.item_id} />
              </span>
              <span className="dtrc-slot-val">{formatGp(item.loot)}</span>
              <span className="dtrc-slot-name">{item.name}</span>
              <ReceiverLine entry={item} hidden={hidden} />
            </div>
          ))}
        </div>
      </Panel>
    ) : null;

  const monthBars =
    byMonth.length > 1 ? (
      <Panel key="months" title={t("Month by month")}>
        <MonthBars months={byMonth} peak={recap.peak_month?.period} t={t} />
      </Panel>
    ) : null;

  const topNpcs = recap.top_npcs.slice(0, countOf(design, "sources", 5));
  const npcMax = Math.max(...topNpcs.map((n) => n.loot), 1);
  const sources = npcAvailable ? (
    <Panel key="sources" title={t("Top sources")} grow>
      <div className="dtrc-rows">
        {topNpcs.map((npc) => (
          <div className="dtrc-row" key={npc.npc_id ?? npc.name}>
            <span className="dtrc-row-fill" style={{ width: `${(npc.loot / npcMax) * 100}%` }} />
            <span className="dtrc-row-name">{npc.name}</span>
            {npc.kills ? (
              <span className="dtrc-row-sub">{npc.kills.toLocaleString()} kc</span>
            ) : null}
            <span className="dtrc-row-val">{formatGp(npc.loot)}</span>
          </div>
        ))}
      </div>
    </Panel>
  ) : null;

  const memberMax = Math.max(...members.map((m) => m.loot), 1);
  const memberPanel =
    members.length > 0 ? (
      <Panel key="members" title={t("Top members")} grow>
        <div className="dtrc-rows">
          {members.map((member, i) => (
            <div className="dtrc-row" key={member.player_id}>
              <span
                className="dtrc-row-fill"
                style={{ width: `${(member.loot / memberMax) * 100}%` }}
              />
              <span className={`dtrc-rank${i < 3 ? ` dtrc-rank-${i + 1}` : ""}`}>{i + 1}</span>
              <span className="dtrc-row-name">{member.name ?? t("Unknown")}</span>
              <span className="dtrc-row-val">{formatGp(member.loot)}</span>
            </div>
          ))}
        </div>
      </Panel>
    ) : null;

  const designed = design ? designedStandouts(recap, design, hidden) : null;
  const standouts = designed ? (
    designed.length > 0 ? (
      <Panel key="standouts" title="Standouts" grow>
        <div className="dtrc-rows">
          {designed.map((c) => {
            const [top, ...rest] = c.entries;
            return (
              <div className="dtrc-row" key={c.key}>
                <span className="dtrc-row-name dtrc-row-stack">
                  <span>
                    {top!.name ?? t("Unknown")}
                    <span className="dtrc-row-sub"> · {t(c.label)}</span>
                  </span>
                  {rest.length > 0 && (
                    <span className="dtrc-runners">
                      {rest
                        .map((e, i) => `${i + 2}. ${e.name ?? t("Unknown")} ${formatUnit(e.value, c.unit)}`)
                        .join("   ")}
                    </span>
                  )}
                </span>
                <span className="dtrc-row-val">
                  {formatUnit(top!.value, c.unit)}
                </span>
              </div>
            );
          })}
        </div>
      </Panel>
    ) : null
  ) : superlatives.length > 0 ? (
      <Panel key="standouts" title="Standouts" grow>
        <div className="dtrc-rows">
          {superlatives.map(([key, value]) => (
            <div className="dtrc-row" key={key}>
              <span className="dtrc-row-name">
                {value!.name ?? t("Unknown")}
                <span className="dtrc-row-sub">
                  {" "}
                  · {t(SUPERLATIVE_LABELS[key] ?? key)}
                </span>
              </span>
              <span className="dtrc-row-val">{value!.count.toLocaleString()}</span>
            </div>
          ))}
        </div>
      </Panel>
    ) : null;

  const milestones =
    achievements.length > 0 ? (
      <Panel key="milestones" title={t("Milestones")}>
        <div className="dtrc-mstones">
          {achievements.map(([key, count]) => (
            <div className="dtrc-mstone" key={key}>
              <div className="dtrc-mstone-num">{count.toLocaleString()}</div>
              <div className="dtrc-mstone-lbl">
                {t(ACHIEVEMENT_LABELS[key] ?? key)}
              </div>
            </div>
          ))}
        </div>
      </Panel>
    ) : null;

  /* Panels only a design can switch on (web154a). Each is omitted when the
     card has nothing for it, like every other panel. */
  const leaderName = (entries: { player_id: number; name?: string | null }[] | undefined) => {
    const top = (entries ?? []).find((e) => !hidden.has(e.player_id));
    return top?.name ?? null;
  };
  const skillRows = (recap.standouts?.skills ?? []).slice(0, countOf(design, "skills", 6));
  const skillMax = Math.max(...skillRows.map((r) => r.total), 1);
  const skillsPanel =
    design && skillRows.length > 0 ? (
      <Panel key="skills" title={t("Skills")} grow>
        <div className="dtrc-rows">
          {skillRows.map((row) => {
            const icon = metricIconUrl(row.metric);
            const who = leaderName(row.entries);
            return (
              <div className="dtrc-row" key={row.metric}>
                <span className="dtrc-row-fill" style={{ width: `${(row.total / skillMax) * 100}%` }} />
                {icon && <img className="dtrc-icon" src={icon} alt="" />}
                <span className="dtrc-row-name">
                  {metricLabel(row.metric)}
                  {who && <span className="dtrc-row-sub"> · {who}</span>}
                </span>
                <span className="dtrc-row-val">{formatGp(row.total)} xp</span>
              </div>
            );
          })}
        </div>
      </Panel>
    ) : null;

  const bossRows = (recap.standouts?.bosses ?? []).slice(0, countOf(design, "bosses", 6));
  const bossMax = Math.max(...bossRows.map((r) => r.total), 1);
  const bossesPanel =
    design && bossRows.length > 0 ? (
      <Panel key="bosses" title={t("Boss kills")} grow>
        <div className="dtrc-rows">
          {bossRows.map((row) => {
            const icon = metricIconUrl(row.metric);
            const who = leaderName(row.entries);
            return (
              <div className="dtrc-row" key={row.metric}>
                <span className="dtrc-row-fill" style={{ width: `${(row.total / bossMax) * 100}%` }} />
                {icon && <img className="dtrc-icon" src={icon} alt="" />}
                <span className="dtrc-row-name">
                  {metricLabel(row.metric)}
                  {who && <span className="dtrc-row-sub"> · {who}</span>}
                </span>
                <span className="dtrc-row-val">{row.total.toLocaleString()} kc</span>
              </div>
            );
          })}
        </div>
      </Panel>
    ) : null;

  const pets = (recap.new_pets ?? []).filter((p) => !hidden.has(p.player_id)).slice(0, countOf(design, "pets", 8));
  const petsPanel =
    design && pets.length > 0 ? (
      <Panel key="pets" title={t("New pets")}>
        <div className="dtrc-pets">
          {pets.map((pet, i) => (
            <div className="dtrc-pet" key={`${pet.player_id}-${pet.item_id ?? i}-${pet.date ?? i}`}>
              <ItemSprite id={pet.item_id} />
              <span className="dtrc-pet-name">{pet.pet ?? t("Pet")}</span>
              <span className="dtrc-pet-who">{pet.name ?? ""}</span>
            </div>
          ))}
        </div>
      </Panel>
    ) : null;

  const noteBody = design?.note?.body?.trim();
  const notePanel = noteBody ? (
    <Panel key="note" title={design?.note?.title?.trim() || t("From the clan")}>
      <div className="dtrc-note-body">{noteBody}</div>
    </Panel>
  ) : null;

  /* Composition. Which panels exist varies enormously — a clan month has
     members and standouts, an annual fold has neither but has twelve months of
     history, a player card has neither and no month bars — so rather than
     distribute panels generically (which left the annual card with one tile
     stretched down an empty 400px column) the poster picks between two shapes:

       two-column  when there ARE per-member panels: gallery + sources left,
                   the member rail right, the way the concept art reads.
       banded      otherwise: every panel full width, one under the next. Pairing
                   two panels side by side looked tempting but the grid stretches
                   both to the taller one's height, so five rows of sources beside
                   three milestone tiles left a hollow bordered box. Full-width
                   bands also give the row text more room, which is what makes
                   them readable at Discord's ~550px embed width.  */
  const rail = [memberPanel, standouts].filter(Boolean);
  const sideCandidates = [...rail, milestones].filter(Boolean);
  const designPanels: Record<string, React.ReactNode> = {
    gallery,
    sources,
    skills: skillsPanel,
    bosses: bossesPanel,
    note: notePanel,
    members: memberPanel,
    standouts,
    milestones,
    pets: petsPanel,
  };
  const placed = design
    ? design.sections
        .filter((s) => s.enabled && s.key !== "drop" && designPanels[s.key])
        .map((s) => ({ key: s.key, column: s.column ?? "main", node: designPanels[s.key] }))
    : [];
  /* `layout` overrides the choice for previews. Forcing two columns still needs
     something to put in the rail, so it degrades to banded rather than drawing
     an empty column. */
  const designMode = design ? (layout !== "auto" ? layout : design.layout) : null;
  const hasSide = placed.some((p) => p.column === "side");
  const hasMain = placed.some((p) => p.column !== "side");
  const twoColumn = design
    ? // A design never draws an empty column: one populated column reads
      // as a single-column card whatever the setting says.
      designMode !== "stacked" && hasSide && hasMain
    : layout === "stacked"
      ? false
      : layout === "columns"
        ? sideCandidates.length > 0
        : rail.length > 0;

  const wide: React.ReactNode[] = [];
  const side: React.ReactNode[] = [];
  const stack: React.ReactNode[] = [];

  if (design) {
    if (monthBars) (twoColumn ? wide : stack).push(monthBars);
    for (const p of placed) {
      if (!twoColumn) stack.push(p.node);
      else if (p.column === "side") side.push(p.node);
      else wide.push(p.node);
    }
  } else if (twoColumn) {
    if (gallery) wide.push(gallery);
    if (monthBars) wide.push(monthBars);
    if (sources) wide.push(sources);
    side.push(...sideCandidates);
  } else {
    if (gallery) stack.push(gallery);
    if (monthBars) stack.push(monthBars);
    if (sources) stack.push(sources);
    stack.push(...rail);
    if (milestones) stack.push(milestones);
  }

  const dropEnabled = design
    ? design.sections.find((s) => s.key === "drop")?.enabled !== false
    : true;
  const drop = dropEnabled ? recap.biggest_drop : null;
  const dropBy = drop && !hidden.has(drop.player_id) ? drop.player_name : null;
  const dropDay = drop?.date ? formatIsoDay(drop.date, false, t) : null;

  // Every figure on the card was frozen at this moment; saying so is what makes a
  // permanent archive URL defensible when the live numbers have since moved on.
  const stamp = recap.generated_at ? formatIsoDay(recap.generated_at, true, t) : null;

  return (
    <div className={fluid ? "dtrc-fit" : undefined}>
      <style dangerouslySetInnerHTML={{ __html: RECAP_CARD_CSS }} />
      <div
        className="dtrc"
        style={
          {
            ...(width ? { width, "--u": `${width / CARD_UNITS}px` } : {}),
            ...accentVars(design),
          } as React.CSSProperties
        }
      >
        <div className="dtrc-in">
          <div className="dtrc-lamp dtrc-lamp-l" aria-hidden />
          <div className="dtrc-lamp dtrc-lamp-r" aria-hidden />
          <span className="dtrc-cnr dtrc-cnr-tl" aria-hidden />
          <span className="dtrc-cnr dtrc-cnr-tr" aria-hidden />
          <span className="dtrc-cnr dtrc-cnr-bl" aria-hidden />
          <span className="dtrc-cnr dtrc-cnr-br" aria-hidden />

          <header className="dtrc-hd">
            <div className="dtrc-eyebrow">
              {isGroup
                ? isAnnual
                  ? t("Clan year in review")
                  : t("Clan recap")
                : isAnnual
                  ? t("Player year in review")
                  : t("Player recap")}
            </div>
            <h1 className="dtrc-title">
              {design?.title?.trim() ||
                (subject?.name ??
                  (isGroup
                    ? t("Group {id}", { id: subject?.id })
                    : t("Player {id}", { id: subject?.id })))}
            </h1>
            <div className="dtrc-period">{formatPeriod(recap.period, t)}</div>
            {design?.headline?.trim() && (
              <div className="dtrc-headline">{design.headline.trim()}</div>
            )}
            {/* Whose clan this player runs with — the one line of context a
                personal card can add that the player didn't already know it
                would say. Omitted for the clanless rather than left blank. */}
            {clans.length > 0 && (
              <div className="dtrc-clans">{clans.map((g) => g.name).join("  ·  ")}</div>
            )}
          </header>

          <Ornament />

          <div className="dtrc-hero">
            <div className="dtrc-plaque dtrc-hero-main">
              <div className="dtrc-lbl">{t("Total loot")}</div>
              <div className="dtrc-hero-num">{formatGp(loot)}</div>
              <div className="dtrc-hero-exact">{loot.toLocaleString()} gp</div>
              {floorNote && <div className="dtrc-hero-exact">{floorNote}</div>}
              {delta !== null && (
                <div className={`dtrc-chip ${delta >= 0 ? "dtrc-chip-up" : "dtrc-chip-down"}`}>
                  {delta >= 0 ? "▲" : "▼"}{" "}
                  {t("{pct}% vs {period}", { pct: Math.abs(delta), period: prevLabel })}
                </div>
              )}
            </div>
            {minis.length > 0 && (
              <div
                className="dtrc-hero-side"
                style={{
                  gridTemplateColumns: `repeat(${minis.length === 4 ? 2 : minis.length}, 1fr)`,
                }}
              >
                {minis}
              </div>
            )}
          </div>

          {twoColumn ? (
            <div className={`dtrc-body dtrc-body-2${design ? " dtrc-body-designed" : ""}`}>
              <div className="dtrc-col">{wide}</div>
              <div className="dtrc-col">{side}</div>
            </div>
          ) : (
            <div className={`dtrc-body${design ? " dtrc-body-designed" : ""}`}>{stack}</div>
          )}

          {drop && (
            <div className="dtrc-feat">
              <div className="dtrc-feat-slot">
                <ItemSprite id={drop.item_id} />
              </div>
              <div className="dtrc-feat-mid">
                <div className="dtrc-lbl">{isAnnual ? t("Drop of the year") : t("Drop of the month")}</div>
                <div className="dtrc-feat-name">{drop.item_name ?? t("Unknown item")}</div>
                <div className="dtrc-feat-meta">
                  {[
                    isGroup && dropBy ? dropBy : null,
                    drop.npc_name ?? null,
                    // Only meaningful from web76a onward; older drops have no KC.
                    drop.kill_count !== null ? `${drop.kill_count.toLocaleString()} kc` : null,
                    dropDay,
                  ]
                    .filter(Boolean)
                    .join("  ·  ")}
                </div>
              </div>
              <div className="dtrc-feat-val">
                <b>{formatGp(drop.total_value)}</b>
                <span className="dtrc-row-sub">{drop.total_value.toLocaleString()} gp</span>
              </div>
              {/* The proof screenshot — the one thing no hiscores-derived tracker
                  can put on a card. Frozen at generation time; the pruner
                  deletes sub-1M screenshots at 30d, so it's often absent. */}
              {drop.image_url && (
                <div className="dtrc-feat-proof">
                  <EmbedImg src={drop.image_url} alt="" />
                </div>
              )}
            </div>
          )}

          <footer className="dtrc-ft">
            <span className="dtrc-ft-brand">DropTracker.io</span>
            <span className="dtrc-ft-note">
              {recap.npc_data_available === false
                ? t("Source breakdown unavailable for this period")
                : isAnnual && recap.npc_months_covered !== undefined && recap.npc_months_covered < byMonth.length
                  ? t("Sources from {covered} of {total} months", {
                      covered: recap.npc_months_covered,
                      total: byMonth.length,
                    })
                  : ""}
            </span>
            <span className="dtrc-ft-right">
              {stamp ? t("Snapshot taken {date}", { date: stamp }) : t("DropTracker recap")}
            </span>
          </footer>
        </div>
      </div>
    </div>
  );
}

/** CSS variables for a design's accent; nothing for the default gold. */
function accentVars(design: RecapDesign | null | undefined): Record<string, string> {
  const key = design?.accent as RecapAccent | undefined;
  if (!key || key === "gold" || !(key in RECAP_ACCENTS)) return {};
  const a = RECAP_ACCENTS[key];
  return {
    "--gold": a.gold,
    "--gold-dim": a.goldDim,
    "--bronze": a.bronze,
    "--bronze-hi": a.bronzeHi,
    "--fill-rgb": a.fillRgb,
  };
}

function MonthBars({
  months,
  peak,
  t,
}: {
  months: { period: string; loot: number }[];
  peak?: string;
  t: Translator;
}) {
  const max = Math.max(...months.map((m) => m.loot), 1);
  return (
    <div className="dtrc-bars">
      {months.map((m) => {
        const month = Number(m.period.split("-")[1]);
        const isPeak = m.period === peak;
        return (
          <div className="dtrc-bar" key={m.period}>
            {/* The fill is a percentage of `.dtrc-bar-track`, NOT of the whole
                column. Sizing it against the column made every tall bar wrong:
                the month label is a flex sibling, so a fill asking for 95% or
                100% overflowed and got *shrunk* to fit, while a 50% bar was
                left alone. September (the year's peak, 100%) drew 58.8px where
                May (94.7%) drew 74px — the highlighted month rendered shorter
                than the month it beat. The track is the plot area and nothing
                else lives in it, so percentages are exact and comparable. */}
            <div className="dtrc-bar-track">
              <div
                className={`dtrc-bar-fill${isPeak ? " dtrc-bar-peak" : ""}`}
                // Floored so an active-but-small month is still visibly present
                // rather than a hairline.
                style={{ height: `${Math.max(6, (m.loot / max) * 100)}%` }}
              >
                {/* Inside the fill and out of flow, anchored to its top edge, so
                    labelling the peak can't change the height it labels. */}
                {isPeak && <span className="dtrc-bar-peak-val">{formatGp(m.loot)}</span>}
              </div>
            </div>
            <div className="dtrc-bar-lbl">
              {MONTHS_SHORT[month - 1] ? t(MONTHS_SHORT[month - 1]!) : m.period}
            </div>
          </div>
        );
      })}
    </div>
  );
}
