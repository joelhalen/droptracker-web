"use client";

/**
 * Clan Wrapped slides: one clan's year (disc services/wrapped_group.py).
 *
 * Drawn by the same story player as the player Wrapped (wrapped-story.tsx),
 * with the same primitives and clock, so capture and the website agree frame
 * for frame. The backend decides which slides appear; an `event` slide
 * carries `index`, the position of its event in `facts.events`.
 */
import { formatGp as formatGpBase } from "@/lib/format";
import {
  countUp,
  dayLabel,
  formatXp,
  hourLabel,
  itemIcon,
  monthLabel,
  npcIcon,
  prog,
  skillIcon,
  type GroupEvent,
  type GroupWrapped,
  type GroupWrappedFacts,
  type WrappedSlide,
} from "@/lib/wrapped";
import {
  Big, Center, cq, GOLD, hoursLabel, Icon, ItemRow, Kicker, Line, MUTED, ordinal, Panel, Rise, StatGrid, topPercent,
} from "./primitives";
import type { Mode } from "./wrapped-story";

type GroupSlideProps = {
  w: GroupWrapped;
  f: GroupWrappedFacts;
  t: number;
  mode: Mode;
  slide: WrappedSlide;
  extra?: React.ReactNode;
};

function clanName(w: GroupWrapped): string {
  return w.facts.clan.name ?? w.subject.name ?? "Your clan";
}

/** The site's own formatter stops at B; the global story runs to trillions. */
function formatGp(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000_000) return `${value < 0 ? "-" : ""}${(abs / 1_000_000_000_000).toFixed(2)}T`;
  return formatGpBase(value);
}

/** The global story (disc services/wrapped_global.py) is the whole site's year,
 *  stored as group 2's: its pages talk about every player, never "the clan". */
function isGlobal(f: GroupWrappedFacts): boolean {
  return (f as { global?: unknown }).global === true;
}

function Intro({ w, f, t, mode }: GroupSlideProps) {
  return (
    <Center>
      <Rise t={t} at={200}>
        <Kicker>DropTracker Wrapped</Kicker>
      </Rise>
      <Rise t={t} at={500} dur={900}>
        <Big size={20}>{w.year}</Big>
      </Rise>
      {f.clan.icon_url ? (
        <Rise t={t} at={900} dur={900} style={{ margin: `${cq(5)} auto` }}>
          <img
            src={f.clan.icon_url}
            alt=""
            style={{ width: cq(34), height: cq(34), objectFit: "contain", borderRadius: cq(4), filter: "drop-shadow(0 0.6cqw 1.6cqw rgba(0,0,0,0.6))" }}
          />
        </Rise>
      ) : (
        <div style={{ height: cq(10) }} />
      )}
      <Rise t={t} at={1400}>
        <Line size={6.4} color="#fff">{clanName(w)}</Line>
      </Rise>
      <Rise t={t} at={1900}>
        <Line>A year of loot, told by {f.clan.members_active.toLocaleString()} {isGlobal(f) ? "players" : "members"}.</Line>
      </Rise>
      {mode === "live" ? (
        <Rise t={t} at={2600}>
          <Line size={3.4}>Tap to continue</Line>
        </Rise>
      ) : null}
    </Center>
  );
}

function TotalLoot({ f, t }: GroupSlideProps) {
  const rank = f.rank;
  return (
    <Center>
      <Rise t={t} at={100}>
        <Kicker>Together you looted</Kicker>
      </Rise>
      <Rise t={t} at={300}>
        <Big size={17}>
          <span style={{ color: GOLD }}>{formatGp(countUp(f.loot.total, prog(t, 400, 2200)))}</span>
        </Big>
        <Line size={5}>GP</Line>
      </Rise>
      <Rise t={t} at={2600}>
        <Line>
          across {f.loot.drops.toLocaleString()} drops
          {f.loot.ehb ? ` and ${Math.round(f.loot.ehb).toLocaleString()} efficient hours of bossing` : ""}
        </Line>
      </Rise>
      {rank ? (
        <Rise t={t} at={3300} style={{ marginTop: cq(6) }}>
          <Big size={9}>{rank.position <= 10 ? `#${rank.position}` : `Top ${topPercent(rank.top_percent)}%`}</Big>
          <Line>of {rank.of.toLocaleString()} clans on DropTracker</Line>
        </Rise>
      ) : null}
      {f.loot.item_floor ? (
        <Rise t={t} at={3800} style={{ marginTop: cq(4) }}>
          <Line size={3}>Counting drops worth {formatGp(f.loot.item_floor)} GP or more</Line>
        </Rise>
      ) : null}
      {f.loot.months_missing?.length ? (
        <Rise t={t} at={4000} style={{ marginTop: cq(2) }}>
          <Line size={3}>Not counted yet: {f.loot.months_missing.map((p) => monthLabel(p, true)).join(", ")}</Line>
        </Rise>
      ) : null}
    </Center>
  );
}

function Monthly({ f, t }: GroupSlideProps) {
  const months = f.loot.by_month ?? [];
  const max = Math.max(1, ...months.map((m) => m.loot));
  const peak = f.loot.peak_month;
  return (
    <Center>
      <Rise t={t} at={100}>
        <Kicker>Month by month</Kicker>
      </Rise>
      <div style={{ display: "flex", alignItems: "flex-end", gap: cq(1.2), height: cq(70), margin: `${cq(6)} 0 ${cq(2)}`, width: "100%" }}>
        {months.map((m, i) => {
          const p = prog(t, 500 + i * 120, 900);
          const isPeak = peak?.period === m.period;
          return (
            <div key={m.period} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end", height: "100%" }}>
              <div
                style={{
                  width: "100%", height: `${(m.loot / max) * 100 * p}%`, minHeight: cq(0.6),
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
          <Line color="#fff" size={5.5}>{monthLabel(peak.period, true)} was the big one</Line>
          <Line>{formatGp(peak.loot)} GP</Line>
        </Rise>
      ) : null}
    </Center>
  );
}

function Mvps({ f, t }: GroupSlideProps) {
  const rows = (f.members ?? []).slice(0, 5);
  return (
    <Center>
      <Rise t={t} at={100}>
        <Kicker>The loot leaders</Kicker>
      </Rise>
      <div style={{ width: "100%", marginTop: cq(6), display: "grid", gap: cq(2.6) }}>
        {rows.map((m, i) => (
          <Rise key={m.player_id} t={t} at={500 + i * 400}>
            <div style={{ display: "flex", alignItems: "center", gap: cq(3), textAlign: "left" }}>
              <div className="font-display" style={{ width: cq(7), fontSize: cq(i === 0 ? 8 : 6), color: GOLD }}>{i + 1}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: cq(i === 0 ? 5.6 : 4.6), fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{m.name ?? "Unknown"}</div>
                <div style={{ height: cq(1.2), marginTop: cq(1), borderRadius: cq(1), background: "rgba(255,255,255,0.15)" }}>
                  <div style={{ width: `${Math.min(100, (m.share / (rows[0]?.share || 1)) * 100 * prog(t, 700 + i * 400, 900))}%`, height: "100%", borderRadius: cq(1), background: i === 0 ? GOLD : "rgba(255,255,255,0.55)" }} />
                </div>
              </div>
              <div style={{ textAlign: "right", fontSize: cq(3.6) }}>
                <div style={{ fontWeight: 700 }}>{formatGp(m.loot)}</div>
                <div style={{ color: MUTED, fontSize: cq(2.9) }}>{Math.round(m.share * 1000) / 10}% of {isGlobal(f) ? "all loot" : "the clan"}</div>
              </div>
            </div>
          </Rise>
        ))}
      </div>
    </Center>
  );
}

function BiggestDrops({ f, t }: GroupSlideProps) {
  const drops = f.loot.biggest_drops ?? [];
  const top = drops[0];
  if (!top) return null;
  const rest = drops.slice(1);
  return (
    <Center>
      <Rise t={t} at={100}>
        <Kicker>The biggest drops</Kicker>
      </Rise>
      <div style={{ margin: `${cq(4)} 0 ${cq(1)}` }}>
        <Icon src={itemIcon(top.item_id)} size={24} t={t} at={500} />
      </div>
      <Rise t={t} at={1100}>
        <Big size={8.5}>{top.item}</Big>
        <Line size={6} color={GOLD}>{formatGp(countUp(top.value, prog(t, 1100, 1400)))} GP</Line>
        <Line size={3.6}>
          {[top.player, top.source ? `from ${top.source}` : null, top.date ? dayLabel(top.date) : null].filter(Boolean).join(" · ")}
        </Line>
        {top.count && top.count > 1 ? (
          <Line size={3.4} color="#fff">{isGlobal(f) ? `${top.count} dropped this year` : `The clan got ${top.count} this year`}</Line>
        ) : null}
      </Rise>
      <div style={{ width: "100%", marginTop: cq(5), display: "grid", gap: cq(1.8) }}>
        {rest.slice(0, 4).map((d, i) => (
          <Rise key={`${d.item_id}-${i}`} t={t} at={2600 + i * 350}>
            <div style={{ display: "flex", alignItems: "center", gap: cq(2.4), textAlign: "left" }}>
              <Icon src={itemIcon(d.item_id)} size={8} t={t} at={2600 + i * 350} />
              <div style={{ flex: 1, minWidth: 0, fontSize: cq(3.6) }}>
                <div style={{ fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{d.item}</div>
                <div style={{ color: MUTED, fontSize: cq(3) }}>
                  {d.player}{d.count && d.count > 1 ? ` · ${d.count} ${isGlobal(f) ? "this year" : "in the clan"}` : ""}
                </div>
              </div>
              <div style={{ fontSize: cq(3.6), fontWeight: 700 }}>{formatGp(d.value)}</div>
            </div>
          </Rise>
        ))}
      </div>
    </Center>
  );
}

function momentTags(m: NonNullable<GroupWrappedFacts["moments"]>[number]): string[] {
  return [
    m.mega ? "Mega rare" : m.one_in ? `1 in ${m.one_in.toLocaleString()}` : null,
    m.account_label,
    m.first ? "first ever" : null,
    m.clan_first ? "a first for the clan" : null,
  ].filter(Boolean) as string[];
}

/** The rarest collection log drops of the year: the ones the clan chat
 *  remembers. The top one gets the stage; the rest line up beneath it. */
function Moments({ f, t }: GroupSlideProps) {
  const ms = f.moments ?? [];
  const top = ms[0];
  if (!top) return null;
  const rest = ms.slice(1);
  return (
    <Center>
      <Rise t={t} at={100}>
        <Kicker>Moments of the year</Kicker>
      </Rise>
      <div style={{ margin: `${cq(4)} 0 ${cq(1)}`, position: "relative" }}>
        <div style={{ position: "absolute", inset: `-${cq(6)}`, borderRadius: "50%", background: `radial-gradient(circle, rgba(240,199,94,${0.35 * prog(t, 500, 1200)}), transparent 65%)` }} />
        <Icon src={itemIcon(top.item_id)} size={24} t={t} at={500} />
      </div>
      <Rise t={t} at={1200}>
        <Big size={8}>{top.item}</Big>
        <Line size={4.6} color="#fff">{top.player}{top.source ? ` at ${top.source}` : ""}</Line>
        <Line size={3.4} color={GOLD}>{momentTags(top).join(" · ")}</Line>
      </Rise>
      <div style={{ width: "100%", marginTop: cq(5), display: "grid", gap: cq(1.6) }}>
        {rest.slice(0, 5).map((m, i) => (
          <Rise key={`${m.item_id}-${m.player}-${i}`} t={t} at={2800 + i * 400}>
            <Panel style={{ display: "flex", alignItems: "center", gap: cq(2.4), padding: `${cq(1.6)} ${cq(2.6)}` }}>
              <Icon src={itemIcon(m.item_id)} size={8} t={t} at={2800 + i * 400} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: cq(3.7), fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {m.item} <span style={{ color: MUTED, fontWeight: 400 }}>· {m.player}</span>
                </div>
                <div style={{ fontSize: cq(2.9), color: GOLD }}>{momentTags(m).join(" · ")}</div>
              </div>
            </Panel>
          </Rise>
        ))}
      </div>
    </Center>
  );
}

function TopBosses({ f, t }: GroupSlideProps) {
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
                <div style={{ fontSize: cq(3.4), color: MUTED }}>{formatGp(n.loot)} GP</div>
              </div>
            </div>
          </Rise>
        ))}
      </div>
      {f.loot.raid_share ? (
        <Rise t={t} at={2600} style={{ marginTop: cq(5) }}>
          <Line>{Math.round(f.loot.raid_share * 100)}% of it came from raids</Line>
        </Rise>
      ) : null}
    </Center>
  );
}

function ClanLog({ f, t }: GroupSlideProps) {
  const c = f.clan_log;
  if (!c?.count) return null;
  return (
    <Center>
      <Rise t={t} at={100}>
        <Kicker>New to the Clan Log</Kicker>
      </Rise>
      <Rise t={t} at={300}>
        <Big size={16}>{countUp(c.count, prog(t, 300, 1200))}</Big>
        <Line>items the clan had never logged before</Line>
        {c.total ? <Line size={3.4}>{c.total.toLocaleString()} logged in all</Line> : null}
      </Rise>
      <div style={{ width: "100%", marginTop: cq(5), display: "grid", gap: cq(1.6) }}>
        {(c.rarest ?? []).slice(0, 5).map((r, i) => (
          <Rise key={r.item_id} t={t} at={1800 + i * 350}>
            <div style={{ display: "flex", alignItems: "center", gap: cq(2.4), textAlign: "left" }}>
              <Icon src={itemIcon(r.item_id)} size={8} t={t} at={1800 + i * 350} />
              <div style={{ flex: 1, minWidth: 0, fontSize: cq(3.7) }}>
                <div style={{ fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r.item}</div>
                <div style={{ color: MUTED, fontSize: cq(3) }}>first by {r.player}</div>
              </div>
              <div style={{ fontSize: cq(3), color: GOLD }}>{r.mega ? "Mega rare" : r.one_in ? `1 in ${r.one_in.toLocaleString()}` : ""}</div>
            </div>
          </Rise>
        ))}
      </div>
    </Center>
  );
}

/** Every distinct pet the clan got, most-received first, with a count. */
function Pets({ f, t }: GroupSlideProps) {
  const pets = f.pets;
  const list = (pets?.list ?? []).slice(0, 16);
  if (!pets?.total || !list.length) return null;
  const cols = list.length > 9 ? 4 : 3;
  return (
    <Center>
      <Rise t={t} at={100}>
        <Kicker>New friends</Kicker>
      </Rise>
      <Rise t={t} at={300}>
        <Big size={14}>{countUp(pets.total, prog(t, 300, 1100))}</Big>
        <Line>
          {pets.total === 1 ? "pet" : "pets"} {isGlobal(f) ? "found an owner" : "joined the clan"}
          {pets.kinds && pets.kinds > 1 ? `, ${pets.kinds} different kinds` : ""}
        </Line>
      </Rise>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: cq(2.4), width: "100%", marginTop: cq(5) }}>
        {list.map((p, i) => (
          <div key={p.item_id} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: cq(0.4), position: "relative" }}>
            <Icon src={itemIcon(p.item_id)} size={cols === 4 ? 11 : 13} t={t} at={1400 + i * 120} />
            {p.count > 1 ? (
              <Rise t={t} at={1500 + i * 120} style={{ position: "absolute", top: 0, right: cq(1) }}>
                <div style={{ fontSize: cq(3), fontWeight: 700, color: "#1a1408", background: GOLD, borderRadius: cq(2), padding: `0 ${cq(1)}` }}>
                  x{p.count}
                </div>
              </Rise>
            ) : null}
            <Rise t={t} at={1500 + i * 120}>
              <div style={{ fontSize: cq(2.5), color: MUTED, maxWidth: cq(22), whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.pet}</div>
            </Rise>
          </div>
        ))}
      </div>
      {pets.kinds && pets.kinds > list.length ? (
        <Rise t={t} at={1600 + list.length * 120} style={{ marginTop: cq(3) }}>
          <Line size={3.2}>and {pets.kinds - list.length} more kinds</Line>
        </Rise>
      ) : null}
    </Center>
  );
}

/** A page the clan wrote itself (lib/wrapped-design.ts). */
function Custom({ f, t, slide }: GroupSlideProps) {
  const pages = (f as { custom_pages?: Record<string, { title: string; body: string; highlight: string }> }).custom_pages;
  const page = slide?.id ? pages?.[slide.id] : undefined;
  if (!page || !(page.title || page.body || page.highlight)) return null;
  return (
    <Center>
      {page.highlight ? (
        <Rise t={t} at={100}>
          <Kicker>{page.highlight}</Kicker>
        </Rise>
      ) : null}
      {page.title ? (
        <Rise t={t} at={400}>
          <Big size={page.title.length > 28 ? 8 : 10}>{page.title}</Big>
        </Rise>
      ) : null}
      {page.body ? (
        <Rise t={t} at={1100} style={{ marginTop: cq(5), width: "100%" }}>
          <Panel>
            <div style={{ fontSize: cq(4), lineHeight: 1.45, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{page.body}</div>
          </Panel>
        </Rise>
      ) : null}
    </Center>
  );
}

/** Log slots that took far longer than the drop rate says they should. */
function Grind({ f, t }: GroupSlideProps) {
  const rows = f.grind ?? [];
  const top = rows[0];
  if (!top) return null;
  return (
    <Center>
      <Rise t={t} at={100}>
        <Kicker>Earned the hard way</Kicker>
      </Rise>
      <div style={{ margin: `${cq(4)} 0 ${cq(1)}` }}>
        <Icon src={itemIcon(top.item_id)} size={20} t={t} at={400} />
      </div>
      <Rise t={t} at={1000}>
        <Big size={7.5}>{top.item}</Big>
        <Line size={4.6} color="#fff">{top.player}{top.account_label ? ` · ${top.account_label}` : ""}</Line>
      </Rise>
      <Rise t={t} at={1700}>
        <Line size={6} color={GOLD}>
          {countUp(top.kc, prog(t, 1700, 1300)).toLocaleString()} kc
        </Line>
        <Line size={3.6}>
          for a 1 in {top.one_in.toLocaleString()} drop{top.source ? ` at ${top.source}` : ""}: {top.ratio}x the rate
        </Line>
      </Rise>
      <div style={{ width: "100%", marginTop: cq(5), display: "grid", gap: cq(1.6) }}>
        {rows.slice(1, 5).map((g, i) => (
          <Rise key={`${g.item_id}-${i}`} t={t} at={3200 + i * 400}>
            <Panel style={{ display: "flex", alignItems: "center", gap: cq(2.4), padding: `${cq(1.6)} ${cq(2.6)}` }}>
              <Icon src={itemIcon(g.item_id)} size={8} t={t} at={3200 + i * 400} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: cq(3.7), fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {g.item} <span style={{ color: MUTED, fontWeight: 400 }}>· {g.player}</span>
                </div>
                <div style={{ fontSize: cq(2.9), color: GOLD }}>
                  {g.kc.toLocaleString()} kc for 1 in {g.one_in.toLocaleString()} · {g.ratio}x
                </div>
              </div>
            </Panel>
          </Rise>
        ))}
      </div>
    </Center>
  );
}

function DeathRow({ name, deaths }: { name: string | null | undefined; deaths: number }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: cq(1.2), fontSize: cq(3.3), minWidth: 0 }}>
      <span title={name ?? undefined} style={{ flex: "1 1 auto", minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{name}</span>
      <b style={{ flex: "0 0 auto", whiteSpace: "nowrap" }}>{deaths.toLocaleString()}</b>
    </div>
  );
}

function Deaths({ f, t }: GroupSlideProps) {
  const d = f.deaths;
  if (!d?.total || !d.planker) return null;
  return (
    <Center>
      <Rise t={t} at={100}>
        <Kicker>Oh dear, you are dead</Kicker>
        <Big size={13}>{countUp(d.total, prog(t, 200, 1200)).toLocaleString()}</Big>
        <Line>deaths across {isGlobal(f) ? "all players" : "the clan"}{d.since ? ` since ${monthLabel(d.since, true)}` : ""}</Line>
      </Rise>
      <Rise t={t} at={1500} style={{ width: "100%", marginTop: cq(4) }}>
        <Panel style={{ borderColor: "rgba(240,199,94,0.6)", textAlign: "center" }}>
          <Line size={3} color={GOLD}>PLANKER OF THE YEAR</Line>
          <div className="font-display" style={{ fontSize: cq(7), fontWeight: 700 }}>{d.planker.name}</div>
          <Line size={3.6} color="#fff">
            {d.planker.deaths.toLocaleString()} deaths{d.planker.favourite ? `, mostly at ${d.planker.favourite}` : ""}
          </Line>
          {d.runners_up?.length ? (
            <Line size={3}>Runners up: {d.runners_up.map((r) => `${r.name} (${r.deaths.toLocaleString()})`).join(", ")}</Line>
          ) : null}
        </Panel>
      </Rise>
      {/* minmax(0, 1fr): a plain 1fr column never shrinks below its longest
          name, which pushed the counts off the page ("The Corrupted Gauntlet
          18,90…" on the global story). Names give way; counts never do. */}
      <div style={{ display: "grid", gridTemplateColumns: d.foes?.length ? "minmax(0, 1fr) minmax(0, 1fr)" : "minmax(0, 1fr)", gap: cq(3), width: "100%", marginTop: cq(4), textAlign: "left" }}>
        {d.places?.length ? (
          <Rise t={t} at={2600} style={{ minWidth: 0 }}>
            <Line size={3} color={GOLD}>DEADLIEST PLACES</Line>
            {d.places.map((p) => <DeathRow key={p.name} name={p.name} deaths={p.deaths} />)}
          </Rise>
        ) : null}
        {d.foes?.length ? (
          <Rise t={t} at={3200} style={{ minWidth: 0 }}>
            <Line size={3} color={GOLD}>DEADLIEST FOES</Line>
            {d.foes.map((p) => <DeathRow key={p.name} name={p.name} deaths={p.deaths} />)}
          </Rise>
        ) : null}
      </div>
      {d.safe || d.pvp ? (
        <Rise t={t} at={3900} style={{ marginTop: cq(4) }}>
          <Line size={3.2}>
            {[d.safe ? `${d.safe.toLocaleString()} in safe content` : null, d.pvp ? `${d.pvp.toLocaleString()} to other players` : null]
              .filter(Boolean).join(" · ")}
          </Line>
        </Rise>
      ) : null}
    </Center>
  );
}

function skillsThrough(months: string[] | undefined): string | null {
  if (!months?.length) return null;
  const last = months[months.length - 1]!;
  return last.endsWith("-12") ? null : `Through ${monthLabel(last, true)}`;
}

function Skills({ f, t }: GroupSlideProps) {
  const sk = f.skills;
  if (!sk?.xp || !sk.skills?.length) return null;
  const max = sk.skills[0]?.xp || 1;
  return (
    <Center>
      <Rise t={t} at={100}>
        <Kicker>Experience earned</Kicker>
        <Big size={14}><span style={{ color: GOLD }}>{formatXp(countUp(sk.xp, prog(t, 200, 1600)))}</span></Big>
        <Line>XP between {sk.measured?.toLocaleString()} {isGlobal(f) ? "players" : "members"}{sk.levels ? `, ${sk.levels.toLocaleString()} levels` : ""}</Line>
      </Rise>
      <div style={{ width: "100%", marginTop: cq(5), display: "grid", gap: cq(1.8) }}>
        {sk.skills.slice(0, 6).map((x, i) => (
          <Rise key={x.slug} t={t} at={1500 + i * 300}>
            <div style={{ display: "flex", alignItems: "center", gap: cq(2.4), textAlign: "left" }}>
              <Icon src={skillIcon(x.slug)} size={7} t={t} at={1500 + i * 300} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: cq(3.7) }}>
                  <b>{x.skill}</b>
                  <span>{formatXp(x.xp)}</span>
                </div>
                <div style={{ height: cq(1), borderRadius: cq(1), background: "rgba(255,255,255,0.15)" }}>
                  <div style={{ width: `${(x.xp / max) * 100 * prog(t, 1700 + i * 300, 800)}%`, height: "100%", borderRadius: cq(1), background: i === 0 ? GOLD : "rgba(255,255,255,0.55)" }} />
                </div>
                <div style={{ fontSize: cq(2.7), color: MUTED }}>led by {x.top.name} ({formatXp(x.top.xp)})</div>
              </div>
            </div>
          </Rise>
        ))}
      </div>
      {skillsThrough(sk.months) ? (
        <Rise t={t} at={3600} style={{ marginTop: cq(3) }}>
          <Line size={2.9}>{skillsThrough(sk.months)} · from Wise Old Man</Line>
        </Rise>
      ) : null}
    </Center>
  );
}

function SkillLeaders({ f, t }: GroupSlideProps) {
  const sk = f.skills;
  const rows = sk?.top_xp ?? [];
  if (rows.length < 3) return null;
  return (
    <Center>
      <Rise t={t} at={100}>
        <Kicker>The XP leaders</Kicker>
      </Rise>
      <div style={{ width: "100%", marginTop: cq(6), display: "grid", gap: cq(2.4) }}>
        {rows.map((m, i) => (
          <Rise key={`${m.name}-${i}`} t={t} at={400 + i * 400}>
            <div style={{ display: "flex", alignItems: "center", gap: cq(3), textAlign: "left" }}>
              <div className="font-display" style={{ width: cq(7), fontSize: cq(i === 0 ? 8 : 6), color: GOLD }}>{i + 1}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: cq(i === 0 ? 5.4 : 4.4), fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{m.name}</div>
                {m.top_skill ? <div style={{ fontSize: cq(3), color: MUTED }}>mostly {m.top_skill}</div> : null}
              </div>
              <div style={{ fontSize: cq(4.2), fontWeight: 700 }}>{formatXp(m.xp)}</div>
            </div>
          </Rise>
        ))}
      </div>
      {sk?.top_levels?.length ? (
        <Rise t={t} at={2800} style={{ marginTop: cq(5), width: "100%" }}>
          <Panel>
            <Line size={3} color={GOLD}>MOST LEVELS GAINED</Line>
            <Line size={3.8} color="#fff">
              {sk.top_levels.map((l) => `${l.name} (${l.levels})`).join(" · ")}
            </Line>
          </Panel>
        </Rise>
      ) : null}
    </Center>
  );
}

function Nines({ f, t }: GroupSlideProps) {
  const sk = f.skills;
  const n = sk?.new_99s;
  if (!n?.count) return null;
  const maxed = sk?.maxed ?? [];
  return (
    <Center>
      <Rise t={t} at={100}>
        <Kicker>Level 99</Kicker>
        <Big size={15}>{countUp(n.count, prog(t, 200, 1100))}</Big>
        <Line>new 99s{n.top_skill ? `, most often ${n.top_skill}` : ""}</Line>
      </Rise>
      {maxed.length ? (
        <Rise t={t} at={1400} style={{ width: "100%", marginTop: cq(4) }}>
          <Panel style={{ borderColor: "rgba(240,199,94,0.7)", textAlign: "center" }}>
            <Line size={3} color={GOLD}>{maxed.length === 1 ? "MAXED THIS YEAR" : `${maxed.length} MAXED THIS YEAR`}
            </Line>
            <Line size={2.7}>
              every skill at 99, Sailing included</Line>
            {maxed.slice(0, 4).map((m) => (
              <div key={`${m.name}-${m.month}`} className="font-display" style={{ fontSize: cq(5.6), fontWeight: 700 }}>
                {m.name} <span style={{ fontSize: cq(3.2), color: MUTED, fontWeight: 400 }}>{monthLabel(m.month, true)}</span>
              </div>
            ))}
          </Panel>
        </Rise>
      ) : null}
      <div style={{ width: "100%", marginTop: cq(4), display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: cq(1.6) }}>
        {n.list.slice(-8).reverse().map((x, i) => (
          <Rise key={`${x.name}-${x.skill}-${i}`} t={t} at={2400 + i * 200} style={{ minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: cq(1.4), textAlign: "left" }}>
              <Icon src={skillIcon(x.skill.toLowerCase())} size={6} t={t} at={2400 + i * 200} />
              <div style={{ minWidth: 0, fontSize: cq(3) }}>
                <div style={{ fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{x.name}</div>
                <div style={{ color: MUTED }}>{x.skill} · {monthLabel(x.month)}</div>
              </div>
            </div>
          </Rise>
        ))}
      </div>
    </Center>
  );
}

function Achievements({ f, t }: GroupSlideProps) {
  const a = f.achievements ?? {};
  const items = [
    a.clog_slots ? { label: "collection log slots", value: a.clog_slots } : null,
    a.pbs ? { label: "personal bests", value: a.pbs } : null,
    a.cas ? { label: "combat achievements", value: a.cas } : null,
    a.quests ? { label: "quests completed", value: a.quests } : null,
    a.slayer_tasks ? { label: "slayer tasks", value: a.slayer_tasks } : null,
    a.deaths ? { label: "deaths, together", value: a.deaths } : null,
  ].filter(Boolean).slice(0, 6) as { label: string; value: number }[];
  if (!items.length) return null;
  return (
    <Center>
      <Rise t={t} at={100}>
        <Kicker>Ticking boxes, together</Kicker>
      </Rise>
      <StatGrid items={items} t={t} />
    </Center>
  );
}

function Awards({ f, t }: GroupSlideProps) {
  const awards = (f.awards ?? []).slice(0, 6);
  if (!awards.length) return null;
  return (
    <Center>
      <Rise t={t} at={100}>
        <Kicker>{isGlobal(f) ? "The DropTracker awards" : "The clan awards"}</Kicker>
      </Rise>
      <div style={{ width: "100%", marginTop: cq(6), display: "grid", gap: cq(2.2) }}>
        {awards.map((a, i) => (
          <Rise key={a.key} t={t} at={500 + i * 450}>
            <Panel style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: cq(2) }}>
              <div>
                <div style={{ fontSize: cq(3), color: GOLD, textTransform: "uppercase", letterSpacing: "0.1em" }}>{a.label ?? a.key}</div>
                <div style={{ fontSize: cq(4.6), fontWeight: 700 }}>{a.name ?? "Unknown"}</div>
              </div>
              <div className="font-display" style={{ fontSize: cq(6), fontWeight: 700 }}>{a.value.toLocaleString()}</div>
            </Panel>
          </Rise>
        ))}
      </div>
    </Center>
  );
}

function eventResult(ev: GroupEvent): string | null {
  if (ev.finish?.place) return `${ordinal(ev.finish.place)} of ${ev.finish.of} clans${ev.finish.team ? ` as ${ev.finish.team}` : ""}`;
  if (ev.winner?.team) return `Won by ${ev.winner.team}`;
  return null;
}

/** Every event at a glance: the overview before each one gets its own slide. */
function Events({ f, t }: GroupSlideProps) {
  const evs = f.events ?? [];
  if (!evs.length) return null;
  const hosted = evs.filter((e) => e.hosted).length;
  const people = Math.max(...evs.map((e) => e.participants));
  return (
    <Center>
      <Rise t={t} at={100}>
        <Kicker>Events</Kicker>
        <Big size={10}>{evs.length} events</Big>
        <Line size={3.8}>
          {hosted ? `${hosted} hosted by the clan` : "played together"}
          {people ? ` · up to ${people} members in one` : ""}
        </Line>
      </Rise>
      <div style={{ width: "100%", marginTop: cq(5), display: "grid", gap: cq(1.8) }}>
        {evs.map((ev, i) => (
          <Rise key={ev.id} t={t} at={900 + i * 400}>
            <Panel style={{ padding: `${cq(1.8)} ${cq(3)}` }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: cq(2), alignItems: "baseline" }}>
                <div style={{ fontSize: cq(4), fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{ev.name}</div>
                <div style={{ fontSize: cq(3), color: GOLD, whiteSpace: "nowrap" }}>{ev.kind_label}</div>
              </div>
              <div style={{ fontSize: cq(3), color: MUTED }}>
                {[`${ev.participants} members`, ev.drops.count ? `${formatGp(ev.drops.value)} GP counted` : null, eventResult(ev)].filter(Boolean).join(" · ")}
              </div>
            </Panel>
          </Rise>
        ))}
      </div>
    </Center>
  );
}

/** One event in full: who played, what it was worth, who carried, how it ended. */
function EventSlide({ f, t, slide }: GroupSlideProps) {
  const ev = (f.events ?? [])[slide.index ?? 0];
  if (!ev) return null;
  const when = ev.start ? `${dayLabel(ev.start)}${ev.end && ev.end !== ev.start ? ` to ${dayLabel(ev.end)}` : ""}` : null;
  const stats = [
    { label: ev.participants === 1 ? "member took part" : "members took part", value: ev.participants },
    ev.drops.count ? { label: ev.drops.count === 1 ? "drop counted" : "drops counted", value: ev.drops.count } : null,
  ].filter(Boolean) as { label: string; value: number }[];
  const result = eventResult(ev);
  return (
    <Center>
      <Rise t={t} at={100}>
        <Kicker>{ev.kind_label}{ev.hosted ? "" : ev.host ? ` · hosted by ${ev.host}` : ""}</Kicker>
        <Big size={ev.name.length > 22 ? 8 : 10}>{ev.name}</Big>
        {when ? <Line size={3.6}>{when}</Line> : null}
      </Rise>
      <StatGrid items={stats} t={t} at={600} />
      <div style={{ width: "100%", marginTop: cq(5), display: "grid", gap: cq(1.8) }}>
        {ev.drops.value ? (
          <Rise t={t} at={2000}>
            <Panel>
              <Line size={3} color={GOLD}>THE DROPS THAT COUNTED</Line>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: cq(2) }}>
                <ItemRow items={ev.drops.top} t={t} at={2200} size={8} />
                <div style={{ fontSize: cq(5), fontWeight: 700 }}>{formatGp(ev.drops.value)} GP</div>
              </div>
              {ev.drops.top[0]?.player ? (
                <Line size={3}>Best: {ev.drops.top[0].name} by {ev.drops.top[0].player}</Line>
              ) : null}
            </Panel>
          </Rise>
        ) : null}
        {ev.mvp?.name || ev.ehe ? (
          <Rise t={t} at={2900}>
            <Panel>
              {ev.mvp?.name ? (
                <Line size={3.6} color="#fff">
                  Carried by <b>{ev.mvp.name}</b>, {ev.mvp.tasks.toLocaleString()} contributions
                </Line>
              ) : null}
              {ev.ehe ? (
                <Line size={3.4}>
                  {hoursLabel(ev.ehe.total)} of efficient play
                  {ev.ehe.top.name ? `, ${ev.ehe.top.name} put in ${hoursLabel(ev.ehe.top.hours)}` : ""}
                </Line>
              ) : null}
            </Panel>
          </Rise>
        ) : null}
        {result || ev.podium?.length ? (
          <Rise t={t} at={3700}>
            <Panel style={{ borderColor: "rgba(240,199,94,0.6)" }}>
              {result ? <Line size={4.2} color={GOLD}>{result}</Line> : null}
              {ev.podium?.length ? (
                <Line size={3.4}>Podium: {ev.podium.filter(Boolean).map((n, i) => `${ordinal(i + 1)} ${n}`).join(", ")}</Line>
              ) : null}
            </Panel>
          </Rise>
        ) : null}
      </div>
    </Center>
  );
}

function Habits({ f, t }: GroupSlideProps) {
  const h = f.habits;
  if (h?.prime_hour == null) return null;
  const hist = h.by_hour ?? [];
  const max = Math.max(1, ...hist);
  return (
    <Center>
      <Rise t={t} at={100}>
        <Kicker>{isGlobal(f) ? "When everyone played" : "When the clan played"}</Kicker>
      </Rise>
      <Rise t={t} at={300}>
        <Big size={13}>{hourLabel(h.prime_hour)}</Big>
        <Line>was prime time (UTC){h.top_weekday ? `, busiest on ${h.top_weekday}s` : ""}</Line>
      </Rise>
      {hist.length === 24 ? (
        <div style={{ display: "flex", alignItems: "flex-end", gap: cq(0.5), height: cq(28), width: "100%", marginTop: cq(8) }}>
          {hist.map((v, i) => (
            <div
              key={i}
              style={{
                flex: 1, height: `${(v / max) * 100 * prog(t, 900 + i * 40, 700)}%`, minHeight: cq(0.4),
                background: i === h.prime_hour ? GOLD : "rgba(255,255,255,0.3)",
                borderRadius: `${cq(0.6)} ${cq(0.6)} 0 0`,
              }}
            />
          ))}
        </div>
      ) : null}
      {h.night_share ? (
        <Rise t={t} at={2600} style={{ marginTop: cq(4) }}>
          <Line>
            {isGlobal(f)
              ? `${Math.round(h.night_share * 100)}% of all drops landed after midnight (UTC)`
              : <>{Math.round(h.night_share * 100)}% of the clan&apos;s active hours were after midnight</>}
          </Line>
        </Rise>
      ) : null}
    </Center>
  );
}

function Persona({ f, t }: GroupSlideProps) {
  const p = f.persona;
  if (!p) return null;
  const reveal = prog(t, 900, 1100);
  return (
    <Center>
      <Rise t={t} at={100}>
        <Kicker>This year, the clan was</Kicker>
      </Rise>
      <div
        className="font-display"
        style={{
          fontSize: cq(12), fontWeight: 700, lineHeight: 1.05, margin: `${cq(8)} 0 ${cq(4)}`,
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

function Summary({ w, f, t, extra }: GroupSlideProps) {
  const rows: [string, string][] = [];
  rows.push(["Loot", `${formatGp(f.loot.total)} GP`]);
  if (f.rank) rows.push(["Clan rank", `#${f.rank.position} of ${f.rank.of}`]);
  rows.push([isGlobal(f) ? "Players with loot" : "Members with loot", f.clan.members_active.toLocaleString()]);
  const top = f.members?.[0];
  if (top?.name) rows.push(["Top looter", top.name]);
  const moment = f.moments?.[0];
  if (moment?.item) rows.push(["Moment of the year", `${moment.item}`]);
  if (f.events?.length) rows.push(["Events", String(f.events.length)]);
  if (f.pets?.total) rows.push(["Pets", String(f.pets.total)]);
  if (f.skills?.xp) rows.push(["XP gained", formatXp(f.skills.xp)]);
  if (f.persona) rows.push(["Persona", f.persona.title]);
  return (
    <Center>
      <Rise t={t} at={100}>
        <Kicker>{clanName(w)}</Kicker>
        <Big size={11}>{w.year} Wrapped</Big>
      </Rise>
      <div
        style={{
          width: "100%", marginTop: cq(6), borderRadius: cq(3), padding: cq(5),
          background: "rgba(0,0,0,0.35)", border: `${cq(0.3)} solid rgba(240,199,94,0.4)`,
          display: "grid", gap: cq(2.4), textAlign: "left",
        }}
      >
        {rows.map(([k, v], i) => (
          <Rise key={k} t={t} at={500 + i * 230}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: cq(3), fontSize: cq(4.2) }}>
              <span style={{ color: MUTED, whiteSpace: "nowrap" }}>{k}</span>
              <span style={{ fontWeight: 700, textAlign: "right" }}>{v}</span>
            </div>
          </Rise>
        ))}
      </div>
      {extra ? (
        <Rise t={t} at={1600} style={{ marginTop: cq(5), width: "100%", position: "relative", zIndex: 4 }}>
          <div style={{ pointerEvents: "auto" }} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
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

export const GROUP_RENDERERS: Record<string, (p: GroupSlideProps) => React.ReactNode> = {
  intro: Intro,
  total_loot: TotalLoot,
  monthly: Monthly,
  mvps: Mvps,
  biggest_drops: BiggestDrops,
  moments: Moments,
  grind: Grind,
  top_bosses: TopBosses,
  clan_log: ClanLog,
  pets: Pets,
  skills: Skills,
  skill_leaders: SkillLeaders,
  nines: Nines,
  achievements: Achievements,
  awards: Awards,
  deaths: Deaths,
  custom: Custom,
  events: Events,
  event: EventSlide,
  habits: Habits,
  persona: Persona,
  summary: Summary,
};
