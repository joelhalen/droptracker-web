import assert from "node:assert/strict";
import { test } from "node:test";
import { AnnouncementInputSchema } from "@droptracker/api-types";
import { cleanAudience, hasAudienceFilter, versionInputOk } from "../lib/announcement-audience";

test("version inputs", () => {
  for (const ok of ["", " ", null, undefined, "6.1", "6.1.56", "v6.1.56 "]) {
    assert.equal(versionInputOk(ok), true, String(ok));
  }
  for (const bad of ["6", "latest", "6.1.x", "6.1.56.2"]) {
    assert.equal(versionInputOk(bad), false, bad);
  }
});

test("unset filters are dropped", () => {
  assert.deepEqual(
    cleanAudience({ leaders: null, version_below: " 6.1.56 ", version_at_least: " " }),
    { version_below: "6.1.56" },
  );
  assert.equal(hasAudienceFilter({ leaders: null, version_below: "" }), false);
  assert.equal(hasAudienceFilter({ discord: "linked" }), true);
});

test("the input schema keeps the pop-up choice and the filters", () => {
  const parsed = AnnouncementInputSchema.parse({
    scope_type: "group",
    group_id: 2,
    title: "T",
    body_md: "",
    in_game_popup: false,
    in_game_audience: { leaders: "leaders", version_below: "6.1.56" },
  });
  assert.equal(parsed.in_game_popup, false);
  assert.deepEqual(parsed.in_game_audience, { leaders: "leaders", version_below: "6.1.56" });
});
