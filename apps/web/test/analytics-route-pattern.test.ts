import assert from "node:assert/strict";
import { test } from "node:test";
import { routePattern } from "../lib/analytics";

test("names, ids and slugs never leave the browser", () => {
  assert.equal(routePattern("/players/Zezima"), "/players/[id]");
  assert.equal(routePattern("/players/Zezima/loot"), "/players/[id]/loot");
  assert.equal(routePattern("/groups/my-clan/events"), "/groups/[id]/events");
  assert.equal(routePattern("/wrapped/2026/6959"), "/wrapped/[id]/[id]");
  assert.equal(routePattern("/events/123?tab=board"), "/events/[id]");
});

test("static routes keep their shape", () => {
  assert.equal(routePattern("/"), "/");
  assert.equal(routePattern("/Leaderboards"), "/leaderboards");
  assert.equal(routePattern("/admin/flags"), "/admin/flags");
  assert.equal(routePattern("/x/" + "a".repeat(40)), "/x/[id]");
});
