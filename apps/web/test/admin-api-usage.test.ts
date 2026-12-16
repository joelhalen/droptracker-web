import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ApiFailureSchema,
  ApiKeyUsageDetailSchema,
  ApiUsageWindowSchema,
} from "@droptracker/api-types";
import {
  compact,
  duration,
  errorRate,
  niceTicks,
  ownerHref,
  ownerLabel,
  parseUsageHours,
  pct,
  rankCounts,
  requestLine,
  statusTone,
  utcStamp,
} from "../lib/api-usage-format";

test("the window only accepts the offered sizes", () => {
  assert.equal(parseUsageHours("72"), 72);
  assert.equal(parseUsageHours(["1", "24"]), 1);
  assert.equal(parseUsageHours("5"), 24);
  assert.equal(parseUsageHours(undefined), 24);
  assert.equal(parseUsageHours("abc"), 24);
});

test("compact numbers stay in full under 10,000", () => {
  assert.equal(compact(9_999), "9,999");
  assert.equal(compact(12_900), "12.9K");
  assert.equal(compact(4_200_000), "4.2M");
  assert.equal(compact(79_362_262), "79.4M");
  assert.equal(compact(null), "—");
});

test("a tiny non-zero share is still visible", () => {
  assert.equal(pct(0), "0%");
  assert.equal(pct(0.0001), "<0.1%");
  assert.equal(pct(0.0066), "0.7%");
  assert.equal(pct(0.4087), "41%");
});

test("durations pick a readable unit", () => {
  assert.equal(duration(840), "840ms");
  assert.equal(duration(3_177.7), "3.2s");
  assert.equal(duration(270_000), "4.5m");
  assert.equal(duration(86_375_004), "24.0h");
});

test("error rate needs requests", () => {
  assert.equal(errorRate(0, 0), "—");
  assert.equal(errorRate(3, 56), "5.4%");
});

test("status tones: ours, budget, caller's", () => {
  assert.equal(statusTone(503), "server");
  assert.equal(statusTone("429"), "limited");
  assert.equal(statusTone(404), "client");
  assert.equal(statusTone(200), "ok");
});

test("owner links: groups to their page, user 0 is a real id", () => {
  assert.equal(ownerHref("group", 379), "/groups/379");
  assert.equal(ownerHref("user", 0), "/admin/users?userId=0");
  assert.equal(ownerHref("global", null), null);
  assert.equal(ownerLabel("group", 379, "Merit"), "Merit");
  assert.equal(ownerLabel("user", 0, null), "user 0");
  assert.equal(ownerLabel("global", null, null), "Global key");
});

test("a failed request reads as the line the caller sent", () => {
  assert.equal(
    requestLine({ method: "GET", path: "/v2/groups/379/players", query: "include=quests" }),
    "GET /v2/groups/379/players?include=quests",
  );
  assert.equal(requestLine({ path: "/v2/nope", query: "" }), "GET /v2/nope");
});

test("timestamps are UTC", () => {
  assert.equal(utcStamp(1_765_376_520), "Dec 10, 14:22 UTC");
});

test("counts rank largest first and drop zeros", () => {
  assert.deepEqual(rankCounts({ a: 1, b: 5, c: 0, d: 5 }), [
    ["b", 5],
    ["d", 5],
    ["a", 1],
  ]);
  assert.deepEqual(rankCounts({ a: 1, b: 2 }, 1), [["b", 2]]);
});

test("axis ticks are round and reach the max", () => {
  assert.deepEqual(niceTicks(0), [0]);
  assert.deepEqual(niceTicks(1_883), [0, 500, 1000, 1500, 2000]);
  const ticks = niceTicks(37);
  assert.ok((ticks[ticks.length - 1] ?? 0) >= 37);
});

test("an older usage window (no detail fields) still parses", () => {
  const w = ApiUsageWindowSchema.parse({
    available: true,
    hours: 24,
    totals: { requests: 3 },
    keys: [{ key_id: 1, requests: 3, cost: 9, players: 1, duration_ms: 30, slow: 0,
             limited: 0, max_ms: 20, errors: 0 }],
  });
  assert.deepEqual(w.owners, []);
  assert.equal(w.keys[0]?.cost_share, 0);
  assert.deepEqual(w.keys[0]?.top_endpoints, []);
});

test("the expanded window parses owners, series and unauthenticated keys", () => {
  const w = ApiUsageWindowSchema.parse({
    available: true,
    hours: 1,
    endpoint_stats: { "groups.players": { requests: 2, cost: 80, duration_ms: 2000, avg_ms: 1000 } },
    series: [{ hour: 1_765_375_200, requests: 4, cost: 80, duration_ms: 2010, errors: 1, limited: 1 }],
    minutes: [{ minute: 1_765_375_260, requests: 1 }],
    owners: [{ owner_type: "group", owner_id: 379, owner_name: "Merit", key_ids: [17, 30],
               requests: 15, cost: 150 }],
    unauthenticated_keys: [{ key_id: 26, count: 4, label: "Merit", state: "revoked" }],
  });
  assert.equal(w.owners[0]?.key_ids.length, 2);
  assert.equal(w.series[0]?.errors, 1);
  assert.equal(w.minutes[0]?.cost, 0);
  assert.equal(w.unauthenticated_keys[0]?.state, "revoked");
});

test("a failure never needs the token, and an unauthenticated one may have no key", () => {
  const f = ApiFailureSchema.parse({ ts: 1, key_id: null, status: 401, path: "/v2/players/1" });
  assert.equal(f.authenticated, false);
  assert.equal(f.method, "GET");
});

test("the key detail parses with its owner and limits", () => {
  const d = ApiKeyUsageDetailSchema.parse({
    available: true,
    hours: 24,
    key: {
      id: 30, label: "Merit", state: "active", tier: "standard", owner_type: "group",
      owner_user_id: null, group_id: 379, display: "dtk_30_ab...", created_at: null,
      last_used_at: null, expires_at: null, revoked_at: null, overrides: {},
      owner_id: 379, owner_name: "Merit",
      limits: { requests_per_min: 60, cost_units_per_min: 200_000, requests_per_day: 10_000,
                max_concurrency: 4 },
    },
    failures: [{ ts: 1, key_id: 30, authenticated: true, status: 400, path: "/v2/x" }],
  });
  assert.equal(d.key.owner_name, "Merit");
  assert.equal(d.key.limits?.max_concurrency, 4);
  assert.equal(d.failures.length, 1);
  assert.deepEqual(d.owner_keys, []);
});
