import assert from "node:assert/strict";
import { test } from "node:test";
import { plainMarkdown, previewLines, spreadMultiline, type PreviewLineMarkup } from "@/lib/embeds";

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

/* Suggestion #292: stacked markdown reaches every line. */
const PLAIN = "Cowhide (104)\nBones (44)";
const plain = (template: string) => spreadMultiline(template, "{item_list}", PLAIN).split("\n");

test("a block quote then a heading heads every line", () => {
  assert.deepEqual(plain(">>> ## {item_list}"), [">>> ## Cowhide (104)", "## Bones (44)"]);
  assert.deepEqual(plain(">>> {item_list}"), [">>> Cowhide (104)", "Bones (44)"]);
});

test("a list then a heading repeats both", () => {
  assert.deepEqual(plain("- ## {item_list}"), ["- ## Cowhide (104)", "- ## Bones (44)"]);
});

test("nested wrappers wrap every line", () => {
  assert.deepEqual(plain("## **__{item_list}__**"), ["## **__Cowhide (104)__**", "## **__Bones (44)__**"]);
  assert.deepEqual(plain("||**{item_list}**||"), ["||**Cowhide (104)**||", "||**Bones (44)**||"]);
  assert.deepEqual(plain("**`{item_list}`**"), ["**`Cowhide (104)`**", "**`Bones (44)`**"]);
});

test("a fence after a heading becomes inline code", () => {
  assert.deepEqual(plain("## ```{item_list}```"), ["## `Cowhide (104)`", "## `Bones (44)`"]);
});

test("preview reads Discord's line-start markdown, stacked", () => {
  const [a, b, c, d] = previewLines(">>> ## Cowhide\n## Bones\n-# small\nplain") as [
    PreviewLineMarkup, PreviewLineMarkup, PreviewLineMarkup, PreviewLineMarkup,
  ];
  assert.deepEqual([a.text, a.quote, a.heading], ["Cowhide", true, 2]);
  assert.deepEqual([b.text, b.quote, b.heading], ["Bones", true, 2]);
  assert.deepEqual([c.text, c.quote, c.small], ["small", true, true]);
  assert.equal(d.quote, true); // ">>> " quotes to the end
  const [e, f] = previewLines("- ## item\n#nospace") as [PreviewLineMarkup, PreviewLineMarkup];
  assert.deepEqual([e.bullet, e.heading, e.text], [true, 2, "item"]);
  assert.deepEqual([f.heading, f.text], [0, "#nospace"]);
});
