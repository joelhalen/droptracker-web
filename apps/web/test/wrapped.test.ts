import { test } from "node:test";
import assert from "node:assert/strict";
import { captureAllowed, captureSignature } from "../lib/wrapped-capture";
import {
  GroupWrappedSchema,
  MyWrappedSchema,
  PlayerEventsSchema,
  PlayerSkillsSchema,
  formatXp,
  WrappedSchema,
  countUp,
  isGroupWrapped,
  dayLabel,
  formatMs,
  hourLabel,
  luckHeadline,
  monthLabel,
  prog,
  sinceLabel,
  slideMs,
  DEFAULT_SLIDE_MS,
} from "../lib/wrapped";

test("prog eases from 0 to 1 over the window and clamps", () => {
  assert.equal(prog(0, 100, 500), 0);
  assert.equal(prog(600, 100, 500), 1);
  assert.equal(prog(10_000, 100, 500), 1);
  const mid = prog(350, 100, 500);
  assert.ok(mid > 0.5 && mid < 1, "ease-out passes the midpoint early");
  assert.equal(prog(99, 100, 0), 0);
  assert.equal(prog(100, 100, 0), 1);
});

test("countUp is whole and bounded", () => {
  assert.equal(countUp(1000, 0), 0);
  assert.equal(countUp(1000, 0.5), 500);
  assert.equal(countUp(1000, 2), 1000);
});

test("labels", () => {
  assert.equal(monthLabel("2026-03"), "Mar");
  assert.equal(monthLabel("2026-03", true), "March");
  assert.equal(monthLabel("bad"), "bad");
  assert.equal(dayLabel("2026-12-25"), "December 25");
  assert.equal(dayLabel(null), "");
  assert.equal(hourLabel(0), "12 AM");
  assert.equal(hourLabel(12), "12 PM");
  assert.equal(hourLabel(20), "8 PM");
  assert.equal(sinceLabel("2026-08"), "Since August");
  assert.equal(sinceLabel(null), null);
});

test("formatMs matches OSRS kill times", () => {
  assert.equal(formatMs(74_300), "1:14.3");
  assert.equal(formatMs(60_000), "1:00");
  assert.equal(formatMs(5_400), "0:05.4");
});

test("luck headline wording follows the basis and direction", () => {
  assert.equal(luckHeadline(82.4, "players"), "Luckier than 82% of DropTracker players");
  assert.equal(luckHeadline(13, "players"), "Drier than 87% of DropTracker players");
  assert.equal(luckHeadline(70, "rates"), "Luckier than 70% of players would have been");
});

test("unknown slide kinds get the default duration", () => {
  assert.equal(slideMs("summary"), 9000);
  assert.equal(slideMs("not_a_kind"), DEFAULT_SLIDE_MS);
});

test("schema accepts a minimal payload and keeps unknown facts", () => {
  const parsed = WrappedSchema.parse({
    scope: "wrapped",
    version: 1,
    year: 2026,
    through: "2026-12-15",
    complete: false,
    subject: { id: 1, name: "Zezima" },
    slides: [{ kind: "intro" }, { kind: "summary" }],
    facts: { loot: { total: 5, drops: 2 }, future_fact: { x: 1 } },
  });
  assert.equal(parsed.subject.name, "Zezima");
  assert.deepEqual((parsed.facts as Record<string, unknown>).future_fact, { x: 1 });
});

test("no visible copy helper produces an em dash", () => {
  for (const s of [
    luckHeadline(10, "players"), luckHeadline(90, "rates"), dayLabel("2026-01-01"),
    sinceLabel("2026-09") ?? "", formatMs(1234),
  ]) {
    assert.ok(!s.includes("—"), s);
  }
});

// The same vector is asserted in disc tests/unit/test_wrapped_media.py: the
// API mints this signature and this page checks it, in two languages.
const VECTOR = "1c8b546784062dcdcfc4fcf97ee76f58b83f275f94553f8496bcda20f6ebba27";

test("capture signature matches the Python minter", () => {
  assert.equal(captureSignature("tok", 6959, 2026, 2_000_000_000), VECTOR);
});

test("capture page: token, signed URL, expiry and scope", () => {
  const now = 1_900_000_000;
  assert.equal(captureAllowed("tok", { k: "tok" }, 6959, 2026, now), true);
  assert.equal(captureAllowed("tok", { k: "nope" }, 6959, 2026, now), false);
  assert.equal(captureAllowed("", { k: "" }, 6959, 2026, now), false);
  const signed = { exp: "2000000000", sig: VECTOR };
  assert.equal(captureAllowed("tok", signed, 6959, 2026, now), true);
  // Another player's or another year's story is not covered.
  assert.equal(captureAllowed("tok", signed, 6960, 2026, now), false);
  assert.equal(captureAllowed("tok", signed, 6959, 2025, now), false);
  // Expired.
  assert.equal(captureAllowed("tok", signed, 6959, 2026, 2_000_000_001), false);
  assert.equal(captureAllowed("tok", { exp: "2000000000" }, 6959, 2026, now), false);
});

const groupStory = {
  scope: "group_wrapped",
  version: 1,
  year: 2026,
  through: "2026-12-16",
  complete: false,
  subject: { id: 7, name: "Clan" },
  slides: [{ kind: "intro" }, { kind: "event", index: 0 }, { kind: "summary" }],
  facts: {
    clan: { id: 7, name: "Clan", icon_url: null, members_total: 300, members_active: 180, iron_members: 20 },
    loot: { total: 1e11, drops: 3_000_000, by_month: [{ period: "2026-01", loot: 5 }], peak_month: null },
    moments: [{
      player: "a", item_id: 27277, item: "Tumeken's shadow (uncharged)", source: "Tombs of Amascut",
      date: "2026-09-23", value: 8e8, one_in: null, mega: true, account_label: "Ironman",
      first: true, clan_first: false, image_url: null, score: 7,
    }],
    events: [{
      id: 1, name: "Bingo", kind: "bingo", kind_label: "Bingo", host: "Clan", hosted: true,
      start: "2026-11-29", end: "2026-12-07", finished: true, multi_clan: false, teams: 3,
      participants: 32, tasks: 400, drops: { count: 400, value: 5e9, top: [] },
      winner: { team: "Blue" }, ehe: { total: 564.1, top: { name: "b", hours: 39 } },
    }],
    rank: null,
    future_fact: { anything: true },
  },
};

test("a clan story parses, keeps unknown facts, and says it is a clan", () => {
  const w = GroupWrappedSchema.parse(groupStory);
  assert.equal(isGroupWrapped(w), true);
  assert.equal(w.slides[1]?.index, 0);
  assert.equal(w.facts.events?.[0]?.ehe?.total, 564.1);
  assert.deepEqual((w.facts as Record<string, unknown>).future_fact, { anything: true });
  // A player story is never mistaken for a clan's, and vice versa.
  assert.equal(WrappedSchema.safeParse(groupStory).success, false);
});

test("a player's events block parses with or without the optional parts", () => {
  const e = PlayerEventsSchema.parse({
    count: 2, tasks: 30, ehe_hours: null,
    list: [
      { id: 1, name: "A", kind_label: "Bingo", host: "X", tasks: 20, drops: { count: 3, value: 9, top: [] },
        team: { name: "Red", place: 1, of: 2 } },
      { id: 2, name: "B", kind_label: "Boss of the Week", tasks: 10, drops: { count: 0, value: 0, top: [] },
        individual: { place: 4, of: 30 } },
    ],
  });
  assert.equal(e.list[0]?.team?.place, 1);
  assert.equal(e.list[1]?.individual?.of, 30);
});

test("the old events block (count/wins) no longer draws a slide", () => {
  assert.equal(PlayerEventsSchema.safeParse({ count: 1, tasks: 3, wins: 1, podiums: 0 }).success, false);
});

test("/me without clans (an older API) still parses", () => {
  const m = MyWrappedSchema.parse({ year: 2026, public: false, staff: true, accounts: [] });
  assert.deepEqual(m.clans, []);
});

test("a clan's capture signature can't open a player's story", () => {
  const now = 1_900_000_000;
  const exp = String(now + 60);
  const clanSig = { exp, sig: captureSignature("tok", "g7", 2026, Number(exp)) };
  assert.equal(captureAllowed("tok", clanSig, "g7", 2026, now), true);
  assert.equal(captureAllowed("tok", clanSig, 7, 2026, now), false);
});

test("clan slides have their own pace", () => {
  assert.ok(slideMs("moments") > DEFAULT_SLIDE_MS);
  assert.ok(slideMs("event") > DEFAULT_SLIDE_MS);
});

test("a version-1 events block drops its slide instead of drawing an empty one", async () => {
  const { storyKinds } = await import("../components/wrapped/wrapped-story");
  const base = {
    scope: "wrapped", version: 1, year: 2026, through: "2026-12-16", complete: false,
    subject: { id: 1, name: "a" },
    slides: [{ kind: "intro" }, { kind: "events" }, { kind: "summary" }],
    facts: { loot: { total: 1, drops: 1 } },
  };
  const old = WrappedSchema.parse({ ...base, facts: { ...base.facts, milestones: { events: { count: 3, wins: 1 } } } });
  assert.deepEqual(storyKinds(old), ["intro", "summary"]);
  const now = WrappedSchema.parse({
    ...base,
    facts: { ...base.facts, milestones: { events: { count: 2, tasks: 4, ehe_hours: null, list: [] } } },
  });
  assert.deepEqual(storyKinds(now), ["intro", "events", "summary"]);
});

test("v2 clan facts: unique pets, grind, deaths, skills", () => {
  const w = GroupWrappedSchema.parse({
    ...groupStory,
    version: 2,
    facts: {
      ...groupStory.facts,
      pets: { total: 5, kinds: 2, list: [
        { item_id: 13262, pet: "Abyssal orphan", count: 4, first: "a", date: "2026-02-01" },
        { item_id: 13225, pet: "Tzrek-jad", count: 1, first: "b", date: "2026-03-01" },
      ] },
      grind: [{ player: "a", item_id: 1, item: "X", source: "Y", kc: 3000, one_in: 512, ratio: 5.9, date: "2026-04-01" }],
      deaths: { total: 900, pvp: 3, safe: 200, since: "2026-07", planker: { name: "a", deaths: 120, favourite: "Wildy" },
        runners_up: [], places: [{ name: "Wildy", deaths: 40 }], foes: [] },
      skills: { months: ["2026-01", "2026-11"], measured: 200, xp: 5e9, levels: 4000,
        skills: [{ skill: "Sailing", slug: "sailing", xp: 1e9, top: { name: "a", xp: 9e7 } }],
        top_xp: [{ name: "a", xp: 2e8, top_skill: "Sailing" }], top_levels: [{ name: "a", levels: 90 }],
        new_99s: { count: 3, top_skill: "Sailing", list: [{ name: "a", skill: "Sailing", month: "2026-05" }] },
        maxed: [{ name: "a", month: "2026-05" }] },
    },
  });
  assert.equal(w.facts.pets?.list?.[0]?.count, 4);
  assert.equal(w.facts.skills?.new_99s?.count, 3);
  assert.equal(w.facts.deaths?.planker?.name, "a");
  assert.equal(formatXp(5e9), "5B");
  assert.equal(formatXp(45_600_000), "45.6M");
  for (const k of ["grind", "deaths", "skills", "skill_leaders", "nines"]) assert.ok(slideMs(k) > DEFAULT_SLIDE_MS);
});

test("a player's skills block parses", () => {
  const s = PlayerSkillsSchema.parse({ months: ["2026-03"], xp: 1e7, levels: 12,
    skills: [{ skill: "Mining", slug: "mining", xp: 1e7 }], new_99s: [], maxed: false });
  assert.equal(s.skills?.[0]?.slug, "mining");
});
