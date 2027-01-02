import assert from "node:assert/strict";
import { test } from "node:test";
import { petAwardNames } from "../lib/events";

const pet = (name: string) => ({ name, id: null });
const catalog = [
  { key: "boss", pets: [pet("Olmlet"), pet("Moxi")] },
  { key: "raids", pets: [pet("Olmlet")] },
  { key: "skilling", pets: [pet("Beaver")] },
  { key: "misc", pets: [pet("Chompy chick")] },
] as unknown as Parameters<typeof petAwardNames>[1];
const task = (config: object, target: string | null = null, type = "pet_collection") =>
  ({ type, target, config: JSON.stringify(config) }) as Parameters<typeof petAwardNames>[0];

test("a listed task offers its own pets without the catalog", () => {
  assert.deepEqual(petAwardNames(task({ pets: ["Vorki", "Moxi"] }), null), ["Moxi", "Vorki"]);
});

test("any pet offers every category but misc, each pet once", () => {
  assert.equal(petAwardNames(task({}), null), null);
  assert.deepEqual(petAwardNames(task({}), catalog), ["Beaver", "Moxi", "Olmlet"]);
});

test("a category task offers that category, misc when asked for", () => {
  assert.deepEqual(petAwardNames(task({ categories: ["raids", "misc"] }), catalog), ["Chompy chick", "Olmlet"]);
});

test("one named pet and other task types have nothing to pick", () => {
  assert.deepEqual(petAwardNames(task({}, "Moxi"), null), []);
  assert.deepEqual(petAwardNames(task({}, null, "item_collection"), null), []);
});
