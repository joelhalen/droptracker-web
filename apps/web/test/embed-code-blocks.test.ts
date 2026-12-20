import assert from "node:assert/strict";
import { test } from "node:test";
import { splitCodeBlocks } from "@/lib/embeds";

/** The embed editor preview shows fenced code blocks the way Discord does
 *  (suggestion #289: they rendered as stray backticks before). */

test("plain text is one text segment", () => {
  assert.deepEqual(splitCodeBlocks("Hello **{player_name}**"), [
    { kind: "text", text: "Hello **{player_name}**" },
  ]);
});

test("a multi-line block between text", () => {
  assert.deepEqual(splitCodeBlocks("Loot:\n```\nTwisted bow\n1.2B\n```\nGz!"), [
    { kind: "text", text: "Loot:" },
    { kind: "code", text: "Twisted bow\n1.2B" },
    { kind: "text", text: "Gz!" },
  ]);
});

test("the language tag is not shown", () => {
  assert.deepEqual(splitCodeBlocks("```ansi\n{item_name}\n```"), [
    { kind: "code", text: "{item_name}" },
  ]);
});

test("a one-line block", () => {
  assert.deepEqual(splitCodeBlocks("```{item_value}```"), [
    { kind: "code", text: "{item_value}" },
  ]);
});

test("an unclosed fence stays text", () => {
  assert.deepEqual(splitCodeBlocks("```\nno end"), [{ kind: "text", text: "```\nno end" }]);
});

test("inline code is left to the inline formatter", () => {
  assert.deepEqual(splitCodeBlocks("Value: `{item_value}`"), [
    { kind: "text", text: "Value: `{item_value}`" },
  ]);
});

test("empty text", () => {
  assert.deepEqual(splitCodeBlocks(""), [{ kind: "text", text: "" }]);
});
