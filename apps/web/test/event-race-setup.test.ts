import assert from "node:assert/strict";
import { test } from "node:test";
import { GroupBankEntrySchema } from "@droptracker/api-types";
import { playersCompete, raceBanner, raceTakesSignups } from "../lib/competition";

test("only races that players join take sign-ups", () => {
  const solo = (participation: string) => ({ competition: { format: "individual" as const, participation } });
  assert.equal(raceTakesSignups(solo("signup")), true);
  assert.equal(raceTakesSignups(solo("whole_clan")), false);
  const team = (formation_mode: string) => ({ formation_mode, competition: { format: "teams" as const } });
  assert.equal(raceTakesSignups(team("self_join")), true);
  assert.equal(raceTakesSignups(team("admin_assign")), false);
});

test("a buy-in row in the clan bank parses and says the event manages it", () => {
  // As served by the API for a race whose buy-ins count in the bank.
  const entry = GroupBankEntrySchema.parse({
    amount: { value: 5000000, value_formatted: "5.00M" }, asset: "gp", confirmed_at: 1798635775,
    created_at: 1798635775, event_id: 73, event_managed: true, event_name: "Boss of the Week",
    holder_player_id: null, holder_rsn: null, id: 19, kind: "event_buyin", note: null,
    outside_event: false, player_id: 1, proof_url: null, review_note: null, rsn: "Player",
    source: "staff", status: "confirmed", submitted_by: null,
  });
  assert.equal(entry.kind, "event_buyin");
  assert.equal(entry.event_managed, true);
});

test("players win the pot themselves without teams", () => {
  assert.equal(playersCompete({ kind: "botw", competition: { format: "individual" } }), true);
  assert.equal(playersCompete({ kind: "botw", competition: { format: "teams" } }), false);
  assert.equal(playersCompete({ kind: "bingo", formation_mode: "solo" }), true);
  assert.equal(playersCompete({ kind: "bingo", formation_mode: "self_join" }), false);
});

test("ready-made banners are for races, once the boss or skill is known", () => {
  assert.equal(raceBanner({ kind: "bingo" }), undefined);
  assert.deepEqual(raceBanner({ kind: "botw", competition: null }), { ready: false });
  assert.deepEqual(raceBanner({ kind: "botw", competition: { metric: { npcs: [] } } }), { ready: false });
  assert.deepEqual(raceBanner({ kind: "botw", competition: { metric: { npcs: ["zulrah"] } } }), { ready: true });
  assert.deepEqual(raceBanner({ kind: "sotw", competition: { metric: { skill: "fishing" } } }), { ready: true });
});
