import { test } from "node:test";
import assert from "node:assert/strict";
import { RecapSchema } from "@droptracker/api-types";
import { rankPlaque } from "../lib/recap-rank";

/**
 * The rank plaque on a recap card (suggestion #268): an ironman with a synced
 * mode is ranked among their own mode, with the global placing underneath.
 */

const rankOf = (r: Record<string, unknown>) =>
  RecapSchema.shape.rank.parse({ position: null, of: null, ...r });

test("an HCIM card leads with the hardcore rank", () => {
  const rank = rankOf({
    position: 3244, of: 8408, percentile: 38.6, previous_position: 4684,
    account_type: "hardcore_ironman", mode_position: 9, mode_of: 99,
    mode_percentile: 9.1, mode_previous_position: 20, mode_previous_of: 105,
  });
  assert.deepEqual(rankPlaque(rank, false), {
    label: "HCIM rank",
    value: "9th",
    hint: "of 99 hardcores  ·  was 20th  ·  3244th overall",
  });
});

test("a big mode board earns a percentile", () => {
  const rank = rankOf({
    position: 50, of: 8000, account_type: "ironman", mode_position: 3, mode_of: 900, mode_percentile: 0.3,
  });
  assert.equal(rankPlaque(rank, false)?.hint, "Top 0.3%  ·  50th overall");
});

test("regular and unknown accounts keep the global rank", () => {
  const rank = rankOf({ position: 12, of: 8000, percentile: 0.2, previous_position: 40 });
  assert.deepEqual(rankPlaque(rank, false), { label: "Global rank", value: "12th", hint: "Top 0.2%  ·  was 40th" });
  // A mode this build does not know falls back rather than printing a raw key.
  const odd = rankOf({ position: 12, of: 8000, account_type: "leagues_mode", mode_position: 1, mode_of: 5 });
  assert.equal(rankPlaque(odd, false)?.label, "Global rank");
});

test("clan cards ignore mode fields and say clan rank", () => {
  const rank = rankOf({ position: 4, of: 300 });
  assert.equal(rankPlaque(rank, true)?.label, "Clan rank");
  assert.equal(rankPlaque(undefined, true), null);
  assert.equal(rankPlaque(rankOf({}), false), null);
});
