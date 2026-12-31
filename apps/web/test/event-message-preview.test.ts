import assert from "node:assert/strict";
import { test } from "node:test";
import { EventMessagePreviewSchema } from "@droptracker/api-types";
import { discordTimestamp } from "@/lib/components-v2";
import { previewLines, standingsRows, tokenValues } from "@/lib/event-message-preview";
import { mockEventMessagePreview } from "@/lib/mock-data";

const tok = (token: string, sample: string) => ({ token, help: "", sample });
const TOKENS = [
  tok("event_name", "Summer Loot Sweep"),
  tok("competition_metric_line", "**Boss** Zulrah — most kills gained wins"),
  tok("pot_started_line", "💰 Prize pot: 50M"),
  tok("player_name", "Zezima"),
];
const OWN = {
  values: {
    event_name: "Spider week",
    competition_metric_line: "**Boss** Sarachnis — most points wins",
    pot_started_line: null,
  },
  example: [],
  standings: null,
};

test("an event's preview shows its own race, not the sample", () => {
  assert.deepEqual(previewLines("{competition_metric_line}", tokenValues(TOKENS, OWN)), [
    { text: "**Boss** Sarachnis — most points wins", example: false },
  ]);
});

test("a line the message leaves out drops, even next to a filled token", () => {
  const values = tokenValues(TOKENS, OWN);
  assert.deepEqual(previewLines("{pot_started_line}", values), []);
  assert.deepEqual(previewLines("{event_name}: {pot_started_line}\nplain", values), [
    { text: "plain", example: false },
  ]);
});

test("text the event can't settle keeps the sample and is marked", () => {
  const values = tokenValues(TOKENS, OWN);
  assert.deepEqual(previewLines("GG {player_name}", values), [
    { text: "GG Zezima", example: true },
  ]);
  const guessed = tokenValues(TOKENS, { ...OWN, example: ["event_name"] });
  assert.equal(previewLines("{event_name}", guessed)[0]?.example, true);
});

test("the clan-wide editor keeps its samples with nothing marked", () => {
  const values = tokenValues(TOKENS);
  assert.equal(values.examples.size, 0);
  assert.match(previewLines("{competition_metric_line}", values)[0]?.text ?? "", /Zulrah/);
});

test("standings keep the block's row count, and a table keeps its header", () => {
  assert.deepEqual(standingsRows("a\nb\nc", 2), { table: false, lines: ["a", "b"] });
  assert.deepEqual(standingsRows("```\n# Player\n1 a\n2 b\n```", 1), {
    table: true,
    lines: ["# Player", "1 a"],
  });
});

test("Discord timestamps read as dates and as relative times", () => {
  const now = Date.UTC(2027, 0, 1);
  const unix = Date.UTC(2027, 0, 4) / 1000;
  assert.equal(discordTimestamp(unix, "R", now, "en-US"), "in 3 days");
  assert.equal(discordTimestamp(now / 1000 - 7200, "R", now, "en-US"), "2 hours ago");
  assert.match(discordTimestamp(unix, "f", now, "en-US"), /January \d, 2027/);
});

test("the mock preview matches the contract", () => {
  EventMessagePreviewSchema.parse(mockEventMessagePreview());
});
