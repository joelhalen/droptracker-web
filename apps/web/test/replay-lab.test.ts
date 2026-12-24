import assert from "node:assert/strict";
import { test } from "node:test";
import { replayLabFile } from "@/lib/replay-lab";

test("replay lab serves only its listed files", () => {
  assert.equal(replayLabFile(undefined)?.name, "index.html");
  assert.equal(replayLabFile(["doom"])?.name, "doom.bundle.gz");
  for (const bad of [["..", "x"], ["index.html"], ["constructor"], ["doom", "x"]])
    assert.equal(replayLabFile(bad), null);
});
