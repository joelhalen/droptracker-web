import assert from "node:assert/strict";
import { test } from "node:test";
import { plainMarkdown, spreadMultiline } from "@/lib/embeds";

/** Combined posts: markdown around {item_list} reaches every item in the
 *  editor preview, as it does in Discord (backend utils/format._spread_multiline). */

const VALUE = "<:item_bones:1> [Bones](https://w/Bones) (`46`)\n[Raw beef](https://w/Raw_beef) (`40`)";
const fill = (template: string) => spreadMultiline(template, "{item_list}", VALUE);

test("a quote starts every line", () => {
  assert.deepEqual(fill("> {item_list}").split("\n"), [
    "> <:item_bones:1> [Bones](https://w/Bones) (`46`)",
    "> [Raw beef](https://w/Raw_beef) (`40`)",
  ]);
});

test("bold wraps every line, with a marker and trailing text", () => {
  assert.deepEqual(fill("> **{item_list}** tail").split("\n"), [
    "> **<:item_bones:1> [Bones](https://w/Bones) (`46`)**",
    "> **[Raw beef](https://w/Raw_beef) (`40`)** tail",
  ]);
});

test("inline code wraps each line as plain text", () => {
  assert.deepEqual(fill("`{item_list}`").split("\n"), ["`Bones (46)`", "`Raw beef (40)`"]);
});

test("a fenced block gets plain lines on their own fence lines", () => {
  assert.equal(fill("```{item_list}```"), "```\nBones (46)\nRaw beef (40)\n```");
});

test("a bare list is unchanged", () => {
  assert.equal(fill("Loot:\n{item_list}"), "Loot:\n" + VALUE);
});

test("plainMarkdown keeps link labels only", () => {
  assert.equal(plainMarkdown("<:x:1> [A](https://a) (`1`)"), "A (1)");
});
