import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  OUR_BASE,
  WOM_DIFFERENCES,
  WOM_ENDPOINTS,
  WOM_EXAMPLES,
  WOM_LIMITS,
  womCurl,
} from "../lib/wom-api-docs";

/**
 * /docs/wom-api: the Wise Old Man compatible API. Public, listed beside the
 * Data API, and honest about what differs.
 */
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("the page is indexable and listed where the Data API is", () => {
  const page = read("../app/(site)/(public)/docs/wom-api/page.tsx");
  assert.match(page, /export default (async )?function WomApiPage/);
  assert.ok(!/robots:/.test(page));
  assert.ok(read("../components/docs-sidebar.tsx").includes("/docs/wom-api"));
  assert.ok(read("../app/(site)/(public)/docs/page.tsx").includes("/docs/wom-api"));
  assert.ok(read("../app/sitemap.ts").includes("/docs/wom-api"));
});

test("it says how to switch and where a key comes from", () => {
  const page = read("../app/(site)/(public)/docs/wom-api/page.tsx");
  assert.ok(page.includes("/docs/api#key"));
  assert.ok(page.includes("x-api-key"));
  assert.equal(OUR_BASE, "https://api.droptracker.io/wom/v2");
  assert.ok(womCurl("/players/x").includes("https://api.droptracker.io/wom/v2/players/x"));
  assert.ok(womCurl("/players/x", "POST").includes("-X POST"));
});

test("every DropTracker tier is above Wise Old Man's keyed limit", () => {
  const number = (s: string) => Number(s.replace(/,/g, ""));
  const wom = WOM_LIMITS.find((row) => !row.ours);
  assert.ok(wom);
  for (const row of WOM_LIMITS.filter((r) => r.ours)) {
    assert.ok(number(row.perMinute) > number(wom.perMinute), row.name);
    assert.ok(number(row.perDay) > number(wom.perDay), row.name);
  }
});

test("no competitions, and no endpoint that edits a clan", () => {
  const paths = WOM_ENDPOINTS.flatMap((group) => group.endpoints);
  assert.ok(paths.length >= 30);
  assert.ok(!paths.some((e) => e.path.includes("competition")));
  const writes = paths.filter((e) => e.method === "POST").map((e) => e.path);
  assert.deepEqual(writes.sort(), ["/groups/:id/update-all", "/players/:username"]);
  assert.ok(WOM_DIFFERENCES.some((d) => /competition/i.test(d.title)));
});

test("the examples are real captures, and the copy keeps to the house style", () => {
  assert.ok(WOM_EXAMPLES.length >= 5);
  assert.ok(WOM_EXAMPLES.some((e) => e.status === 404));
  for (const ex of WOM_EXAMPLES) JSON.parse(ex.body);
  const copy = read("../app/(site)/(public)/docs/wom-api/page.tsx") + read("../lib/wom-api-docs.ts");
  assert.ok(!copy.includes("—"), "no em-dashes");
  assert.ok(!/\bAI\b/.test(copy));
});
