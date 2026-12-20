"use client";

/**
 * DropTracker Wrapped: the tap-through year story.
 *
 * One component, two clocks:
 *
 * - **live** (the website): a requestAnimationFrame clock advances through each
 *   slide; tap right / left (or arrow keys) to move, hold to pause.
 * - **capture** (the GIF and video renderers): nothing moves by itself. The
 *   renderer calls `window.__wrappedSeek(slide, ms)` for every frame and
 *   screenshots it. Every animation here is a pure function of that clock (see
 *   `prog` in lib/wrapped.ts), never a CSS keyframe, so a captured frame is
 *   exactly what the website shows at that instant.
 *
 * The frame is 9:16 and every size is in `cqw` (percent of the frame's width),
 * so the same markup renders a phone screen, a 540px GIF and a 1080px video
 * without a second layout.
 *
 * Which slides appear, and in what order, is decided by the backend
 * (services/wrapped.py `build_slides`); an unknown kind is skipped.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CharacterViewer } from "@/components/character-viewer";
import { useReducedMotion } from "@/components/motion";
import { formatGp } from "@/lib/format";
import {
  countUp,
  dayLabel,
  formatMs,
  formatXp,
  hourLabel,
  itemIcon,
  luckHeadline,
  monthLabel,
  npcIcon,
  prog,
  sinceLabel,
  skillIcon,
  slideMs,
  PlayerEventsSchema,
  PlayerSkillsSchema,
  type AnyWrapped,
  type PlayerEvents,
  type Wrapped,
  type WrappedFacts,
  type WrappedSlide,
  isGroupWrapped,
} from "@/lib/wrapped";
import {
  Big, Center, cq, GOLD, hoursLabel, Icon, ItemRow, Kicker, Line, MUTED, ordinal, Panel, Rise, StatGrid, topPercent,
} from "./primitives";
import { GROUP_RENDERERS } from "./group-slides";
import { SlideCopyContext } from "./primitives";
import { applyDesign } from "@/lib/wrapped-design";

export type Mode = "live" | "capture";

type SlideProps = {
  w: Wrapped;
  f: WrappedFacts;
  t: number;
  mode: Mode;
  slide: WrappedSlide;
  /** Live-only controls the closing slide shows in place of its footer. */
  extra?: React.ReactNode;
};

declare global {
  interface Window {
    __wrapped?: { kinds: string[]; durations: number[] };
    __wrappedSeek?: (slide: number, ms: number) => void;
    __wrappedReady?: () => boolean;
  }
}

// --------------------------------------------------------------------------
// Look
// --------------------------------------------------------------------------
const THEMES: Record<string, [string, string]> = {
  intro: ["#1b120a", "#3a250f"],
  total_loot: ["#0f1a10", "#24411f"],
  monthly: ["#0e1620", "#1d3550"],
  biggest_drop: ["#1d1306", "#5a3a0c"],
  top_bosses: ["#1a0c0c", "#4a1717"],
  luck: ["#0d1418", "#16404a"],
  driest: ["#1c160c", "#4d3b16"],
  spooned: ["#0c1a14", "#1d5b40"],
  pets: ["#160f1d", "#3d2453"],
  habits: ["#0b1020", "#22285a"],
  best_day: ["#1a1308", "#4d3610"],
  persona: ["#140a1a", "#4a1a52"],
  summary: ["#0d0f0b", "#2b2a16"],
  events: ["#0c1418", "#1c3d4d"],
  // Clan stories
  mvps: ["#1a1308", "#4d3610"],
  biggest_drops: ["#1d1306", "#5a3a0c"],
  moments: ["#120a1c", "#3f1d5e"],
  clan_log: ["#0c1a14", "#1d5b40"],
  achievements: ["#0d1418", "#16404a"],
  awards: ["#1a0c0c", "#4a1717"],
  event: ["#0c1418", "#1c3d4d"],
  custom: ["#1b120a", "#4a3312"],
};
const DEFAULT_THEME: [string, string] = ["#10120e", "#2a2f22"];

/** Drifting embers behind every slide, positioned from the clock so a
 *  captured frame is reproducible. */
function Embers({ t, seed }: { t: number; seed: number }) {
  const dots = useMemo(
    () =>
      Array.from({ length: 18 }, (_, i) => {
        const r = Math.sin((i + 1) * 12.9898 + seed * 78.233) * 43758.5453;
        const f = r - Math.floor(r);
        return { x: (f * 100) % 100, speed: 0.6 + ((f * 7) % 1) * 1.4, size: 0.5 + ((f * 13) % 1) * 1.1, phase: f * 6.28 };
      }),
    [seed],
  );
  return (
    <div aria-hidden style={{ position: "absolute", inset: 0, overflow: "hidden", pointerEvents: "none" }}>
      {dots.map((d, i) => {
        const y = 110 - ((t / 1000) * d.speed * 9 + d.phase * 20) % 130;
        const x = d.x + Math.sin(t / 1400 + d.phase) * 3;
        return (
          <span
            key={i}
            style={{
              position: "absolute",
              left: `${x}%`,
              top: `${y}%`,
              width: cq(d.size),
              height: cq(d.size),
              borderRadius: "50%",
              background: GOLD,
              opacity: 0.35,
              boxShadow: `0 0 ${cq(d.size * 2)} ${GOLD}`,
            }}
          />
        );
      })}
    </div>
  );
}

/** The character model, marked so the capture readiness check can wait for
 *  it: a model is settled once it has drawn its canvas or given up. */
function Model({ playerId, fingerprint }: { playerId: number; fingerprint: string }) {
  return (
    <div data-wrapped-model="">
      <CharacterViewer playerId={playerId} fingerprint={fingerprint} maxWidth={9999} />
    </div>
  );
}

// --------------------------------------------------------------------------
// Slides
// --------------------------------------------------------------------------
function Intro({ w, f, t, mode }: SlideProps) {
  const name = w.subject.name ?? "Adventurer";
  const fp = f.character?.current;
  return (
    <Center>
      <Rise t={t} at={200}>
        <Kicker>DropTracker Wrapped</Kicker>
      </Rise>
      <Rise t={t} at={500} dur={900}>
        <Big size={20}>{w.year}</Big>
      </Rise>
      {fp ? (
        <Rise t={t} at={900} dur={900} style={{ width: cq(52), margin: `${cq(3)} auto` }}>
          <Model playerId={w.subject.id} fingerprint={fp} />
        </Rise>
      ) : (
        <div style={{ height: cq(8) }} />
      )}
      <Rise t={t} at={1400}>
        <Line size={6} color="#fff">{name}</Line>
      </Rise>
      <Rise t={t} at={1900}>
        <Line>Your year in loot, luck and grind.</Line>
      </Rise>
      {mode === "live" ? (
        <Rise t={t} at={2600}>
          <Line size={3.4}>Tap to continue</Line>
        </Rise>
      ) : null}
    </Center>
  );
}

function TotalLoot({ f, t }: SlideProps) {
  const total = f.loot.total;
  const rank = f.rank;
  return (
    <Center>
      <Rise t={t} at={100}>
        <Kicker>This year you looted</Kicker>
      </Rise>
      <Rise t={t} at={300}>
        <Big size={17}>
          <span style={{ color: GOLD }}>{formatGp(countUp(total, prog(t, 400, 2200)))}</span>
        </Big>
        <Line size={5}>GP</Line>
      </Rise>
      <Rise t={t} at={2600}>
        <Line>
          across {f.loot.drops.toLocaleString()} drops
        </Line>
      </Rise>
      {rank ? (
        <Rise t={t} at={3300} style={{ marginTop: cq(6) }}>
          <Big size={9}>Top {topPercent(rank.top_percent)}%</Big>
          <Line>
            #{rank.position.toLocaleString()} of {rank.of.toLocaleString()} players
          </Line>
        </Rise>
      ) : null}
    </Center>
  );
}

function Monthly({ f, t }: SlideProps) {
  const months = f.loot.by_month ?? [];
  const max = Math.max(1, ...months.map((m) => m.loot));
  const peak = f.loot.peak_month;
  return (
    <Center>
      <Rise t={t} at={100}>
        <Kicker>Month by month</Kicker>
      </Rise>
      <div style={{ display: "flex", alignItems: "flex-end", gap: cq(1.2), height: cq(70), margin: `${cq(6)} 0 ${cq(2)}` }}>
        {months.map((m, i) => {
          const p = prog(t, 500 + i * 120, 900);
          const isPeak = peak?.period === m.period;
          return (
            <div key={m.period} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end", height: "100%" }}>
              <div
                style={{
                  width: "100%",
                  height: `${(m.loot / max) * 100 * p}%`,
                  minHeight: cq(0.6),
                  borderRadius: `${cq(1)} ${cq(1)} 0 0`,
                  background: isPeak ? GOLD : "rgba(255,255,255,0.35)",
                  boxShadow: isPeak ? `0 0 ${cq(3)} ${GOLD}` : undefined,
                }}
              />
              <div style={{ fontSize: cq(2.6), marginTop: cq(1), color: MUTED }}>{monthLabel(m.period).slice(0, 1)}</div>
            </div>
          );
        })}
      </div>
      {peak ? (
        <Rise t={t} at={2400}>
          <Line color="#fff" size={5.5}>
            {monthLabel(peak.period, true)} was your month
          </Line>
          <Line>{formatGp(peak.loot)} GP</Line>
        </Rise>
      ) : null}
    </Center>
  );
}

function BiggestDrop({ f, t }: SlideProps) {
  const d = f.loot.biggest_drop;
  if (!d) return null;
  return (
    <Center>
      <Rise t={t} at={100}>
        <Kicker>Your biggest drop</Kicker>
      </Rise>
      <div style={{ margin: `${cq(6)} 0` }}>
        <Icon src={itemIcon(d.item_id)} size={30} t={t} at={600} />
      </div>
      <Rise t={t} at={1400}>
        <Big size={9}>{d.item_name}</Big>
      </Rise>
      <Rise t={t} at={1900}>
        <Line size={7} color={GOLD}>
          {formatGp(countUp(d.total_value, prog(t, 1900, 1500)))} GP
        </Line>
      </Rise>
      <Rise t={t} at={2800}>
        <Line>
          {d.npc_name ? `from ${d.npc_name}` : null}
          {d.date ? ` on ${dayLabel(d.date)}` : null}
        </Line>
      </Rise>
    </Center>
  );
}

function TopBosses({ f, t }: SlideProps) {
  const rows = (f.loot.top_npcs ?? []).slice(0, 5);
  return (
    <Center>
      <Rise t={t} at={100}>
        <Kicker>Where the loot came from</Kicker>
      </Rise>
      <div style={{ width: "100%", marginTop: cq(5), display: "grid", gap: cq(2.4) }}>
        {rows.map((n, i) => (
          <Rise key={n.npc_id} t={t} at={500 + i * 350}>
            <div style={{ display: "flex", alignItems: "center", gap: cq(3), textAlign: "left" }}>
              <div className="font-display" style={{ width: cq(6), fontSize: cq(6), color: GOLD }}>{i + 1}</div>
              <Icon src={npcIcon(n.npc_id)} size={11} t={t} at={500 + i * 350} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: cq(4.6), fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{n.name}</div>
                <div style={{ fontSize: cq(3.4), color: MUTED }}>
                  {formatGp(n.loot)} GP{n.kills ? ` · ${n.kills.toLocaleString()} kills` : ""}
                </div>
              </div>
            </div>
          </Rise>
        ))}
      </div>
      {f.loot.unique_bosses ? (
        <Rise t={t} at={2600} style={{ marginTop: cq(5) }}>
          <Line>{f.loot.unique_bosses} different bosses in all</Line>
        </Rise>
      ) : null}
    </Center>
  );
}

function Luck({ f, t }: SlideProps) {
  const luck = f.luck;
  if (!luck || luck.percentile == null) return null;
  const pct = luck.percentile;
  const p = prog(t, 900, 2200);
  const shown = pct * p;
  const angle = -90 + (shown / 100) * 180;
  return (
    <Center>
      <Rise t={t} at={100}>
        <Kicker>Your luck this year</Kicker>
      </Rise>
      <div style={{ position: "relative", width: cq(70), height: cq(38), margin: `${cq(7)} auto ${cq(2)}` }}>
        <div
          style={{
            position: "absolute", inset: 0, borderRadius: `${cq(35)} ${cq(35)} 0 0`,
            background: "conic-gradient(from 270deg at 50% 100%, #c2412d 0deg, #d9a23a 90deg, #3fae5c 180deg, transparent 180deg)",
            opacity: 0.85,
          }}
        />
        <div style={{ position: "absolute", left: cq(9), right: cq(9), top: cq(9), bottom: 0, borderRadius: `${cq(26)} ${cq(26)} 0 0`, background: "rgba(10,14,18,0.92)" }} />
        <div
          style={{
            position: "absolute", left: "50%", bottom: 0, width: cq(1.2), height: cq(32),
            background: "#fff", transformOrigin: "50% 100%", transform: `translateX(-50%) rotate(${angle}deg)`,
            borderRadius: cq(1),
          }}
        />
      </div>
      <Rise t={t} at={3200}>
        <Big size={8}>{luckHeadline(pct, luck.basis)}</Big>
      </Rise>
      {luck.expected != null && luck.received != null ? (
        <Rise t={t} at={3900} style={{ marginTop: cq(3) }}>
          <Line>
            The drop rates said {Number(luck.expected).toFixed(1)} rare drops. You got {luck.received}.
          </Line>
        </Rise>
      ) : null}
    </Center>
  );
}

function Dry({ f, t }: SlideProps) {
  const d = f.luck?.driest;
  if (!d) return null;
  return (
    <Center>
      <Rise t={t} at={100}>
        <Kicker>Your driest grind</Kicker>
      </Rise>
      <div style={{ margin: `${cq(5)} 0` }}>
        <Icon src={itemIcon(d.item_id)} size={22} t={t} at={500} />
      </div>
      <Rise t={t} at={1000}>
        <Big size={8}>{d.item_name}</Big>
      </Rise>
      <Rise t={t} at={1700}>
        <Line color="#fff" size={5.5}>
          {d.kills.toLocaleString()} {d.npc_name} kills. {d.received === 0 ? "Not one." : `Only ${d.received}.`}
        </Line>
      </Rise>
      <Rise t={t} at={2700} style={{ marginTop: cq(4) }}>
        <Line>
          At 1/{d.rate?.toLocaleString()} you were due {Number(d.expected).toFixed(1)}.
        </Line>
      </Rise>
      {d.one_in ? (
        <Rise t={t} at={3600} style={{ marginTop: cq(3) }}>
          <Big size={7}>
            <span style={{ color: GOLD }}>Only 1 in {d.one_in.toLocaleString()}</span>
          </Big>
          <Line>players would be this dry</Line>
        </Rise>
      ) : null}
    </Center>
  );
}

function Spoon({ f, t }: SlideProps) {
  const d = f.luck?.spooned;
  if (!d) return null;
  return (
    <Center>
      <Rise t={t} at={100}>
        <Kicker>Spooned</Kicker>
      </Rise>
      <div style={{ margin: `${cq(5)} 0` }}>
        <Icon src={itemIcon(d.item_id)} size={24} t={t} at={500} />
      </div>
      <Rise t={t} at={1000}>
        <Big size={8}>{d.item_name}</Big>
      </Rise>
      <Rise t={t} at={1700}>
        <Line color="#fff" size={5.5}>
          {d.received > 1 ? `${d.received} of them` : "Got it"} in {d.kills.toLocaleString()} {d.npc_name} kills
        </Line>
      </Rise>
      <Rise t={t} at={2700} style={{ marginTop: cq(4) }}>
        <Line>At 1/{d.rate?.toLocaleString()} most players would still be waiting.</Line>
      </Rise>
      {d.one_in ? (
        <Rise t={t} at={3600} style={{ marginTop: cq(3) }}>
          <Big size={7}>
            <span style={{ color: GOLD }}>1 in {d.one_in.toLocaleString()}</span>
          </Big>
          <Line>players are this lucky</Line>
        </Rise>
      ) : null}
    </Center>
  );
}

function Pets({ f, t }: SlideProps) {
  const pets = (f.milestones?.pets as { item_id: number | null; name: string; date: string | null }[] | undefined) ?? [];
  if (!pets.length) return null;
  return (
    <Center>
      <Rise t={t} at={100}>
        <Kicker>New followers</Kicker>
      </Rise>
      <Rise t={t} at={300}>
        <Big size={15}>{countUp(pets.length, prog(t, 300, 800))}</Big>
        <Line>{pets.length === 1 ? "pet" : "pets"} this year</Line>
      </Rise>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: cq(4), marginTop: cq(6) }}>
        {pets.slice(0, 8).map((p, i) => (
          <div key={`${p.item_id}-${i}`} style={{ width: cq(24), textAlign: "center" }}>
            <Icon src={itemIcon(p.item_id)} size={14} t={t} at={1100 + i * 450} />
            <Rise t={t} at={1300 + i * 450}>
              <div style={{ fontSize: cq(3.2), fontWeight: 600 }}>{p.name}</div>
              <div style={{ fontSize: cq(2.8), color: MUTED }}>{dayLabel(p.date)}</div>
            </Rise>
          </div>
        ))}
      </div>
    </Center>
  );
}

function Skills({ f, t }: SlideProps) {
  const parsed = PlayerSkillsSchema.safeParse((f as Record<string, unknown>).skills);
  if (!parsed.success || !parsed.data.xp) return null;
  const sk = parsed.data;
  const top = sk.skills ?? [];
  const nines = sk.new_99s ?? [];
  const last = sk.months?.[sk.months.length - 1];
  return (
    <Center>
      <Rise t={t} at={100}>
        <Kicker>Experience earned</Kicker>
        <Big size={15}><span style={{ color: GOLD }}>{formatXp(countUp(sk.xp ?? 0, prog(t, 200, 1400)))}</span></Big>
        <Line>XP{sk.levels ? `, ${sk.levels.toLocaleString()} levels gained` : ""}</Line>
      </Rise>
      <div style={{ display: "grid", gap: cq(2.4), width: "100%", marginTop: cq(5) }}>
        {top.map((x, i) => (
          <Rise key={x.slug} t={t} at={1400 + i * 400}>
            <Panel style={{ display: "flex", alignItems: "center", gap: cq(3) }}>
              <Icon src={skillIcon(x.slug)} size={8} t={t} at={1400 + i * 400} />
              <div style={{ flex: 1, fontSize: cq(4.2), fontWeight: 700, textAlign: "left" }}>{x.skill}</div>
              <div style={{ fontSize: cq(4), color: GOLD }}>{formatXp(x.xp)}</div>
            </Panel>
          </Rise>
        ))}
      </div>
      {sk.maxed ? (
        <Rise t={t} at={3000} style={{ marginTop: cq(4) }}>
          <Big size={7}><span style={{ color: GOLD }}>Maxed out</span></Big>
        </Rise>
      ) : nines.length ? (
        <Rise t={t} at={3000} style={{ marginTop: cq(4) }}>
          <Line size={4} color="#fff">
            New 99{nines.length > 1 ? "s" : ""}: {nines.map((n) => n.skill).join(", ")}
          </Line>
        </Rise>
      ) : null}
      {last && !last.endsWith("-12") ? (
        <Rise t={t} at={3400} style={{ marginTop: cq(3) }}>
          <Line size={2.9}>Through {monthLabel(last, true)} · from Wise Old Man</Line>
        </Rise>
      ) : null}
    </Center>
  );
}

function Habits({ f, t }: SlideProps) {
  const h = f.habits;
  if (!h?.days_active) return null;
  const hist = h.by_hour ?? [];
  const max = Math.max(1, ...hist);
  return (
    <Center>
      <Rise t={t} at={100}>
        <Kicker>How you played</Kicker>
      </Rise>
      <Rise t={t} at={300}>
        <Big size={15}>{countUp(h.days_active, prog(t, 300, 1200))}</Big>
        <Line>days with loot</Line>
      </Rise>
      {h.longest_streak && h.longest_streak.days > 1 ? (
        <Rise t={t} at={1500} style={{ marginTop: cq(4) }}>
          <Line color="#fff" size={5.2}>
            Longest streak: {h.longest_streak.days} days in a row
          </Line>
          <Line size={3.6}>
            {dayLabel(h.longest_streak.start)} to {dayLabel(h.longest_streak.end)}
          </Line>
        </Rise>
      ) : null}
      {hist.length === 24 ? (
        <div style={{ display: "flex", alignItems: "flex-end", gap: cq(0.5), height: cq(24), width: "100%", marginTop: cq(7) }}>
          {hist.map((v, i) => (
            <div
              key={i}
              style={{
                flex: 1,
                height: `${(v / max) * 100 * prog(t, 2300 + i * 40, 700)}%`,
                minHeight: cq(0.4),
                background: i === h.prime_hour ? GOLD : "rgba(255,255,255,0.3)",
                borderRadius: `${cq(0.6)} ${cq(0.6)} 0 0`,
              }}
            />
          ))}
        </div>
      ) : null}
      {h.prime_hour != null ? (
        <Rise t={t} at={3600} style={{ marginTop: cq(3) }}>
          <Line>
            Prime time: {hourLabel(h.prime_hour)}
            {h.timezone && h.timezone !== "UTC" ? "" : " UTC"}
            {h.top_weekday ? `, mostly on ${h.top_weekday}s` : ""}
          </Line>
        </Rise>
      ) : null}
    </Center>
  );
}

function BestDay({ f, t }: SlideProps) {
  const b = f.habits?.best_day;
  if (!b) return null;
  return (
    <Center>
      <Rise t={t} at={100}>
        <Kicker>Your best day</Kicker>
      </Rise>
      <Rise t={t} at={400}>
        <Big size={12}>{dayLabel(b.date)}</Big>
      </Rise>
      <Rise t={t} at={1100}>
        <Line size={7} color={GOLD}>
          {formatGp(countUp(b.loot, prog(t, 1100, 1600)))} GP
        </Line>
        <Line>in a single day</Line>
      </Rise>
    </Center>
  );
}

function Pbs({ f, t }: SlideProps) {
  const pbs = f.milestones?.pbs as
    | { count: number; bosses?: number; best_improvement?: { npc_id: number; npc_name: string | null; team_size: string; from_ms: number; to_ms: number; cut_ms: number } }
    | undefined;
  if (!pbs?.count) return null;
  const best = pbs.best_improvement;
  return (
    <Center>
      <Rise t={t} at={100}>
        <Kicker>Faster every time</Kicker>
      </Rise>
      <Rise t={t} at={300}>
        <Big size={15}>{countUp(pbs.count, prog(t, 300, 1000))}</Big>
        <Line>personal bests{pbs.bosses ? ` across ${pbs.bosses} bosses` : ""}</Line>
      </Rise>
      {best ? (
        <Rise t={t} at={1600} style={{ marginTop: cq(7) }}>
          <Icon src={npcIcon(best.npc_id)} size={14} t={t} at={1600} />
          <Line color="#fff" size={5}>{best.npc_name}{best.team_size && best.team_size !== "Solo" ? ` (${best.team_size})` : ""}</Line>
          <Big size={9}>
            {formatMs(best.from_ms)} <span style={{ color: MUTED }}>to</span> <span style={{ color: GOLD }}>{formatMs(best.to_ms)}</span>
          </Big>
          <Line>You cut {formatMs(best.cut_ms)} off your time</Line>
        </Rise>
      ) : null}
    </Center>
  );
}

function Collection({ f, t }: SlideProps) {
  const m = f.milestones ?? {};
  const items = [
    m.clog_slots ? { label: "new collection log slots", value: m.clog_slots as number } : null,
    m.cas ? { label: "combat achievements", value: m.cas as number } : null,
    m.quests ? { label: "quests completed", value: m.quests as number } : null,
    m.clan_log_firsts ? { label: "Clan Log items you got first", value: m.clan_log_firsts as number } : null,
  ].filter(Boolean) as { label: string; value: number }[];
  if (!items.length) return null;
  return (
    <Center>
      <Rise t={t} at={100}>
        <Kicker>Ticking boxes</Kicker>
      </Rise>
      <StatGrid items={items} t={t} />
    </Center>
  );
}

function Milestone({ kicker, value, label, extra, since, t }: {
  kicker: string; value: number; label: string; extra?: string | null; since?: string | null; t: number;
}) {
  return (
    <Center>
      <Rise t={t} at={100}>
        <Kicker>{kicker}</Kicker>
      </Rise>
      <Rise t={t} at={300}>
        <Big size={16}>{countUp(value, prog(t, 300, 1300)).toLocaleString()}</Big>
        <Line>{label}</Line>
      </Rise>
      {extra ? (
        <Rise t={t} at={1800} style={{ marginTop: cq(5) }}>
          <Line color="#fff" size={5}>{extra}</Line>
        </Rise>
      ) : null}
      {since ? (
        <Rise t={t} at={2400} style={{ marginTop: cq(4) }}>
          <Line size={3.2}>{sinceLabel(since)}, when we started tracking it</Line>
        </Rise>
      ) : null}
    </Center>
  );
}

function Slayer({ f, t }: SlideProps) {
  const s = f.milestones?.slayer as { tasks: number; top_master?: string; best_streak?: number; since?: string } | undefined;
  if (!s) return null;
  const extra = [s.top_master ? `Favourite master: ${s.top_master}` : null, s.best_streak ? `Best streak: ${s.best_streak}` : null].filter(Boolean).join(". ");
  return <Milestone kicker="Slayer" value={s.tasks} label="tasks completed" extra={extra} since={s.since} t={t} />;
}

function Pvp({ f, t }: SlideProps) {
  const p = f.milestones?.pvp as { kills: number; loot?: number; since?: string } | undefined;
  if (!p) return null;
  return <Milestone kicker="The Wilderness" value={p.kills} label="player kills" extra={p.loot ? `${formatGp(p.loot)} GP in PvP loot` : null} since={p.since} t={t} />;
}

function Delve({ f, t }: SlideProps) {
  const d = f.milestones?.delve as { deepest: number } | undefined;
  if (!d) return null;
  return <Milestone kicker="Doom of Mokhaiotl" value={d.deepest} label="deepest delve level" t={t} />;
}

function Deaths({ f, t }: SlideProps) {
  const d = f.milestones?.deaths as { count: number; top_place?: string; top_place_count?: number; since?: string } | undefined;
  if (!d) return null;
  const extra = d.top_place ? `Most of them at ${d.top_place} (${d.top_place_count})` : null;
  return <Milestone kicker="Oh dear, you are dead" value={d.count} label="deaths" extra={extra} since={d.since} t={t} />;
}

function Events({ f, t }: SlideProps) {
  const parsed = PlayerEventsSchema.safeParse(f.milestones?.events);
  if (!parsed.success) return null;
  const e = parsed.data;
  const head = [
    `${e.tasks.toLocaleString()} ${e.tasks === 1 ? "contribution" : "contributions"}`,
    e.ehe_hours ? `${hoursLabel(e.ehe_hours)} of efficient play` : null,
  ].filter(Boolean).join(" · ");
  return (
    <Center>
      <Rise t={t} at={100}>
        <Kicker>Team player</Kicker>
        <Big size={10}>{e.count} events</Big>
        <Line size={3.6}>{head}</Line>
      </Rise>
      <div style={{ display: "grid", gap: cq(2.4), width: "100%", marginTop: cq(5) }}>
        {e.list.map((ev, i) => (
          <Rise key={ev.id} t={t} at={700 + i * 700}>
            <EventCard ev={ev} t={t} at={900 + i * 700} />
          </Rise>
        ))}
      </div>
    </Center>
  );
}

function EventCard({ ev, t, at }: { ev: PlayerEvents["list"][number]; t: number; at: number }) {
  const place = ev.team?.place
    ? `${ordinal(ev.team.place)} of ${ev.team.of}${ev.team.name ? ` · ${ev.team.name}` : ""}`
    : ev.individual?.place
      ? `${ordinal(ev.individual.place)} of ${ev.individual.of}`
      : null;
  const bits = [
    ev.drops.count ? `${ev.drops.count.toLocaleString()} ${ev.drops.count === 1 ? "drop" : "drops"} counted, ${formatGp(ev.drops.value)} GP` : null,
    ev.ehe_hours ? `${hoursLabel(ev.ehe_hours)} efficient` : null,
  ].filter(Boolean);
  return (
    <Panel>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: cq(2) }}>
        <div style={{ fontSize: cq(4.3), fontWeight: 700, lineHeight: 1.15 }}>{ev.name}</div>
        {place ? <div style={{ fontSize: cq(3.4), color: GOLD, whiteSpace: "nowrap" }}>{place.split(" · ")[0]}</div> : null}
      </div>
      <Line size={3}>{[ev.kind_label, ev.host, ev.team?.name].filter(Boolean).join(" · ")}</Line>
      {bits.length ? <Line size={3.2} color="#fff">{bits.join(" · ")}</Line> : null}
      {ev.drops.top.length ? (
        <div style={{ marginTop: cq(1) }}>
          <ItemRow items={ev.drops.top} t={t} at={at} size={7} />
        </div>
      ) : null}
    </Panel>
  );
}

function Badges({ f, t }: SlideProps) {
  const b = f.milestones?.badges as { total: number; top: { name: string; count: number }[] } | undefined;
  if (!b) return null;
  return (
    <Center>
      <Rise t={t} at={100}>
        <Kicker>Badges earned</Kicker>
      </Rise>
      <Rise t={t} at={300}>
        <Big size={15}>{countUp(b.total, prog(t, 300, 1000))}</Big>
      </Rise>
      <div style={{ marginTop: cq(5), display: "grid", gap: cq(2) }}>
        {b.top.slice(0, 4).map((x, i) => (
          <Rise key={x.name} t={t} at={1200 + i * 300}>
            <Line color="#fff" size={4.4}>
              {x.name}
              {x.count > 1 ? ` x${x.count}` : ""}
            </Line>
          </Rise>
        ))}
      </div>
    </Center>
  );
}

function Clan({ f, t }: SlideProps) {
  const groups = f.clan?.groups ?? [];
  if (!groups.length) return null;
  return (
    <Center>
      <Rise t={t} at={100}>
        <Kicker>You looted alongside</Kicker>
      </Rise>
      <div style={{ display: "grid", gap: cq(3), marginTop: cq(6) }}>
        {groups.map((g, i) => (
          <Rise key={g.id} t={t} at={500 + i * 450}>
            <Big size={9}>{g.name}</Big>
          </Rise>
        ))}
      </div>
      {f.milestones?.clan_log_firsts ? (
        <Rise t={t} at={1800} style={{ marginTop: cq(6) }}>
          <Line>
            You were first in your clan to {f.milestones.clan_log_firsts} Clan Log items
          </Line>
        </Rise>
      ) : null}
    </Center>
  );
}

function Character({ w, f, t }: SlideProps) {
  const c = f.character;
  if (!c?.current) return null;
  const pair = c.then && c.now ? [c.then, c.now] : null;
  return (
    <Center>
      <Rise t={t} at={100}>
        <Kicker>{pair ? "Then and now" : "Looking the part"}</Kicker>
      </Rise>
      {pair ? (
        <div style={{ display: "flex", alignItems: "flex-end", gap: cq(4), width: "100%", marginTop: cq(5) }}>
          {pair.map((look, i) => (
            <Rise key={look.fingerprint} t={t} at={500 + i * 700} style={{ flex: "1 1 0", minWidth: 0 }}>
              <Model playerId={w.subject.id} fingerprint={look.fingerprint} />
              <Line size={3.6}>{dayLabel(look.date)}</Line>
            </Rise>
          ))}
        </div>
      ) : (
        <Rise t={t} at={500} style={{ width: cq(60), marginTop: cq(5) }}>
          <Model playerId={w.subject.id} fingerprint={c.current} />
        </Rise>
      )}
    </Center>
  );
}

function Persona({ f, t }: SlideProps) {
  const p = f.persona;
  if (!p) return null;
  const reveal = prog(t, 900, 1100);
  return (
    <Center>
      <Rise t={t} at={100}>
        <Kicker>Your persona</Kicker>
      </Rise>
      <div
        className="font-display"
        style={{
          fontSize: cq(13), fontWeight: 700, lineHeight: 1.05, margin: `${cq(8)} 0 ${cq(4)}`,
          color: GOLD, opacity: reveal, transform: `scale(${0.7 + 0.3 * reveal})`,
          textShadow: `0 0 ${cq(4 * reveal)} rgba(240,199,94,0.6)`,
        }}
      >
        {p.title}
      </div>
      <Rise t={t} at={2200}>
        <Line color="#fff" size={5}>{p.blurb}</Line>
      </Rise>
      <div style={{ marginTop: cq(6), display: "grid", gap: cq(1.6) }}>
        {p.reasons.map((r, i) => (
          <Rise key={r} t={t} at={3000 + i * 400}>
            <Line>{r}</Line>
          </Rise>
        ))}
      </div>
    </Center>
  );
}

function Summary({ w, f, t, extra }: SlideProps) {
  const rows: [string, string][] = [];
  rows.push(["Loot", `${formatGp(f.loot.total)} GP`]);
  if (f.rank) rows.push(["Rank", `Top ${topPercent(f.rank.top_percent)}%`]);
  if (f.loot.biggest_drop?.item_name) rows.push(["Biggest drop", f.loot.biggest_drop.item_name]);
  if (f.luck?.percentile != null) rows.push(["Luck", `${Math.round(f.luck.percentile)}th percentile`]);
  const pets = (f.milestones?.pets as unknown[] | undefined)?.length;
  if (pets) rows.push(["Pets", String(pets)]);
  if (f.habits?.days_active) rows.push(["Days with loot", String(f.habits.days_active)]);
  if (f.persona) rows.push(["Persona", f.persona.title]);
  return (
    <Center>
      <Rise t={t} at={100}>
        <Kicker>{w.subject.name}</Kicker>
        <Big size={11}>{w.year} Wrapped</Big>
      </Rise>
      <div
        style={{
          width: "100%", marginTop: cq(6), borderRadius: cq(3), padding: cq(5),
          background: "rgba(0,0,0,0.35)", border: `${cq(0.3)} solid rgba(240,199,94,0.4)`,
          display: "grid", gap: cq(2.6), textAlign: "left",
        }}
      >
        {rows.map(([k, v], i) => (
          <Rise key={k} t={t} at={500 + i * 250}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: cq(3), fontSize: cq(4.4) }}>
              <span style={{ color: MUTED, whiteSpace: "nowrap" }}>{k}</span>
              <span style={{ fontWeight: 700, textAlign: "right" }}>{v}</span>
            </div>
          </Rise>
        ))}
      </div>
      {extra ? (
        <Rise t={t} at={1600} style={{ marginTop: cq(5), width: "100%", position: "relative", zIndex: 4 }}>
          {/* Taps here must not change slide. */}
          <div
            style={{ pointerEvents: "auto" }}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            {extra}
          </div>
        </Rise>
      ) : (
        <Rise t={t} at={2800} style={{ marginTop: cq(5) }}>
          <Line size={3.6}>droptracker.io</Line>
        </Rise>
      )}
    </Center>
  );
}

const RENDERERS: Record<string, (p: SlideProps) => React.ReactNode> = {
  intro: Intro,
  total_loot: TotalLoot,
  monthly: Monthly,
  biggest_drop: BiggestDrop,
  top_bosses: TopBosses,
  luck: Luck,
  driest: Dry,
  spooned: Spoon,
  pets: Pets,
  skills: Skills,
  habits: Habits,
  best_day: BestDay,
  pbs: Pbs,
  collection: Collection,
  slayer: Slayer,
  pvp: Pvp,
  delve: Delve,
  deaths: Deaths,
  events: Events,
  badges: Badges,
  clan: Clan,
  character: Character,
  persona: Persona,
  summary: Summary,
};

/** The slides this story can draw, in order. A kind this build doesn't know
 *  (a newer payload) is skipped. */
export function storySlides(w: AnyWrapped): WrappedSlide[] {
  if (isGroupWrapped(w)) return w.slides.filter((s) => s.kind in GROUP_RENDERERS);
  return w.slides.filter((s) => {
    if (!(s.kind in RENDERERS)) return false;
    // A version-1 story carries the old events block (count and wins), which
    // the per-event slide can't draw: skip it rather than show an empty frame.
    if (s.kind === "events") return PlayerEventsSchema.safeParse(w.facts.milestones?.events).success;
    return true;
  });
}

export function storyKinds(w: AnyWrapped): string[] {
  return storySlides(w).map((s) => s.kind);
}

function renderSlide(w: AnyWrapped, slide: WrappedSlide | undefined, t: number, mode: Mode, extra?: React.ReactNode) {
  if (!slide) return null;
  if (isGroupWrapped(w)) {
    const R = GROUP_RENDERERS[slide.kind];
    if (!R) return null;
    return (
      <SlideCopyContext.Provider value={slide.copy ?? null}>
        <R w={w} f={w.facts} t={t} mode={mode} slide={slide} extra={extra} />
        {slide.copy?.note ? (
          <div style={{ position: "absolute", left: cq(6), right: cq(6), bottom: cq(7), zIndex: 1, textAlign: "center",
            fontSize: cq(3.4), color: "#fff", opacity: prog(t, 2200, 600), whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
            {slide.copy.note}
          </div>
        ) : null}
      </SlideCopyContext.Provider>
    );
  }
  const R = RENDERERS[slide.kind];
  return R ? <R w={w} f={w.facts} t={t} mode={mode} slide={slide} extra={extra} /> : null;
}

// --------------------------------------------------------------------------
// Player
// --------------------------------------------------------------------------
export function WrappedStory({
  wrapped,
  mode = "live",
  initialSlide = 0,
  width,
  onClose,
  endActions,
  music,
}: {
  /** Live only: a soundtrack URL that overrides the clan's pick (the
   *  designer's preview). Null plays nothing. */
  music?: string | null;
  wrapped: AnyWrapped;
  mode?: Mode;
  initialSlide?: number;
  /** Fixed frame width in px (capture). Live mode fills the viewport. */
  width?: number;
  onClose?: () => void;
  /** Live only: shown on the closing slide (the video and GIF controls). */
  endActions?: React.ReactNode;
}) {
  // A clan's story is drawn as the clan arranged it (lib/wrapped-design.ts).
  const view = useMemo(() => (isGroupWrapped(wrapped) ? applyDesign(wrapped) : wrapped), [wrapped]);
  const slides = useMemo(() => storySlides(view), [view]);
  const musicUrl =
    mode !== "live" ? null : music !== undefined ? music : isGroupWrapped(view) ? (view.music?.url ?? null) : null;
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [muted, setMuted] = useState(false);
  const [audioStarted, setAudioStarted] = useState(false);
  // Swapping tracks (the designer) keeps playing if music was already on.
  useEffect(() => {
    const a = audioRef.current;
    if (a && audioStarted && musicUrl) void a.play().catch(() => {});
  }, [musicUrl, audioStarted]);
  const kinds = useMemo(() => slides.map((s) => s.kind), [slides]);
  const durations = useMemo(() => kinds.map(slideMs), [kinds]);
  const [index, setIndex] = useState(Math.min(initialSlide, Math.max(0, kinds.length - 1)));
  const [t, setT] = useState(mode === "capture" ? 0 : 0);
  const [paused, setPaused] = useState(false);
  const reduced = useReducedMotion();
  const frameRef = useRef<HTMLDivElement>(null);

  const go = useCallback(
    (next: number) => {
      setIndex(Math.min(Math.max(0, next), kinds.length - 1));
      setT(0);
    },
    [kinds.length],
  );

  // Live clock. Reduced motion jumps every animation to its end state but
  // still advances slides, so the story stays readable.
  useEffect(() => {
    if (mode !== "live") return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = now - last;
      last = now;
      if (!paused) {
        setT((prev) => {
          const next = prev + dt;
          const dur = durations[index] ?? 0;
          if (next >= dur && index < kinds.length - 1) {
            setIndex((i) => i + 1);
            return 0;
          }
          return Math.min(next, dur);
        });
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [mode, paused, index, durations, kinds.length]);

  // Capture clock: the renderer drives it.
  useEffect(() => {
    if (mode !== "capture") return;
    window.__wrapped = { kinds, durations };
    window.__wrappedSeek = (slide: number, ms: number) => {
      setIndex(Math.min(Math.max(0, slide), kinds.length - 1));
      setT(ms);
    };
    window.__wrappedReady = () => {
      const root = frameRef.current;
      if (!root) return false;
      const imgs = Array.from(root.querySelectorAll("img"));
      const models = Array.from(root.querySelectorAll("[data-wrapped-model]"));
      return (
        imgs.every((img) => img.complete) &&
        models.every((m) => m.querySelector("canvas") || (m.textContent ?? "").trim())
      );
    };
    return () => {
      delete window.__wrappedSeek;
      delete window.__wrappedReady;
    };
  }, [mode, kinds, durations]);

  useEffect(() => {
    if (mode !== "live") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key === " ") go(index + 1);
      else if (e.key === "ArrowLeft") go(index - 1);
      else if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, index, go, onClose]);

  const kind = kinds[index] ?? "";
  const shownT = mode === "live" && reduced ? 60_000 : t;
  const [c0, c1] = THEMES[kind] ?? DEFAULT_THEME;

  const frameStyle: React.CSSProperties = {
    position: "relative",
    containerType: "inline-size",
    aspectRatio: "9 / 16",
    overflow: "hidden",
    color: "#fff",
    background: `radial-gradient(120% 80% at 50% 0%, ${c1}, ${c0} 70%)`,
    userSelect: "none",
    ...(width
      ? { width }
      : { width: "min(100vw, calc(100dvh * 9 / 16))", maxHeight: "100dvh" }),
  };

  const hasExtra = mode === "live" && kinds[index] === "summary" && endActions != null;

  return (
    <div ref={frameRef} style={frameStyle} className="font-sans">
      <Embers t={mode === "live" && reduced ? 0 : t + index * 3000} seed={index} />

      {/* Progress segments */}
      <div style={{ position: "absolute", top: cq(3), left: cq(4), right: cq(4), display: "flex", gap: cq(1), zIndex: 3 }}>
        {kinds.map((k, i) => {
          const fill = i < index ? 1 : i > index ? 0 : Math.min(1, t / (durations[i] ?? 1));
          return (
            <div key={`${k}-${i}`} style={{ flex: 1, height: cq(0.7), borderRadius: cq(1), background: "rgba(255,255,255,0.25)", overflow: "hidden" }}>
              <div style={{ width: `${fill * 100}%`, height: "100%", background: "#fff" }} />
            </div>
          );
        })}
      </div>
      <div style={{ position: "absolute", top: cq(6), left: cq(4), right: cq(4), display: "flex", justifyContent: "space-between", alignItems: "center", zIndex: 3, fontSize: cq(3.2), color: MUTED }}>
        <span className="font-display">DropTracker</span>
        {mode === "live" && onClose ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            aria-label="Close"
            style={{ fontSize: cq(5), lineHeight: 1, color: "#fff", background: "none", border: 0, cursor: "pointer" }}
          >
            ×
          </button>
        ) : null}
      </div>

      {renderSlide(view, slides[index], shownT, mode, hasExtra ? endActions : undefined)}

      {musicUrl ? (
        <>
          <audio ref={audioRef} src={musicUrl} loop preload="auto" muted={muted} />
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              const a = audioRef.current;
              if (a && !audioStarted) {
                void a.play().catch(() => {});
                setAudioStarted(true);
                setMuted(false);
              } else setMuted((m) => !m);
            }}
            aria-label={!audioStarted || muted ? "Play music" : "Mute music"}
            style={{ position: "absolute", bottom: cq(3), right: cq(4), zIndex: 4, fontSize: cq(3), color: "#fff",
              background: "rgba(0,0,0,0.35)", border: "1px solid rgba(255,255,255,0.3)", borderRadius: cq(3), padding: `${cq(0.8)} ${cq(2)}`, cursor: "pointer" }}
          >
            {!audioStarted || muted ? "♪ Music off" : "♪ Music on"}
          </button>
        </>
      ) : null}

      {mode === "live" ? (
        <div
          // Normally above the slide, so a tap anywhere moves on. With
          // controls on the closing slide it goes underneath: the slide passes
          // taps through (pointer-events none) except on its controls.
          style={{ position: "absolute", inset: 0, zIndex: hasExtra ? 0 : 2, display: "flex" }}
          onPointerDown={() => {
            setPaused(true);
            const a = audioRef.current;
            if (a && !audioStarted) {
              void a.play().catch(() => {});
              setAudioStarted(true);
            }
          }}
          onPointerUp={() => setPaused(false)}
          onPointerLeave={() => setPaused(false)}
        >
          <button type="button" aria-label="Previous" style={{ flex: 1, background: "none", border: 0 }} onClick={() => go(index - 1)} />
          <button type="button" aria-label="Next" style={{ flex: 2, background: "none", border: 0 }} onClick={() => go(index + 1)} />
        </div>
      ) : null}
    </div>
  );
}
