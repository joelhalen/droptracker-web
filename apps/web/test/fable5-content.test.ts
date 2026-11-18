import { strict as assert } from "node:assert";
import { test } from "node:test";
import { ARMOURY, ASSET_BASE, BOSSES, findBoss, findItem } from "../app/(site)/fable5/content";
import catalog from "../app/(site)/fable5/catalog.json";
import generated from "../app/(site)/fable5/catalog.generated.json";

/**
 * The catalogue (hand-written) and the exporter's output (generated) must agree:
 * a boss or item the page names but the export never produced would draw
 * nothing. These fail when the catalogue is edited without re-running the export.
 */

test("every catalogued boss and form has an exported model", () => {
  const exported = generated.bosses as Record<string, unknown>;
  for (const boss of catalog.bosses as { slug: string; forms?: { slug: string }[] }[]) {
    for (const slug of [boss.slug, ...(boss.forms ?? []).map((f) => f.slug)]) {
      assert.ok(exported[slug], `no exported model for ${slug}`);
    }
  }
  assert.equal(BOSSES.length, catalog.bosses.length);
});

test("every catalogued drop and pet resolved to an item", () => {
  const items = generated.items as Record<string, { id: number }>;
  for (const boss of catalog.bosses as { slug: string; drops: string[]; pet?: string }[]) {
    for (const name of [...boss.drops, ...(boss.pet ? [boss.pet] : [])]) {
      assert.ok((items[name]?.id ?? 0) > 0, `${boss.slug}: "${name}" did not resolve`);
    }
  }
  assert.deepEqual(generated.unresolved, []);
});

test("a boss lists its uniques first and its pet last, as a creature", () => {
  for (const boss of BOSSES) {
    const pets = boss.drops.filter((d) => d.pet);
    assert.ok(pets.length <= 1, `${boss.slug} has more than one pet`);
    if (pets.length === 1) {
      assert.equal(boss.drops[boss.drops.length - 1], pets[0], `${boss.slug}: pet is not last`);
      assert.ok(pets[0]!.creature, `${boss.slug}: pet is not drawn as its follower NPC`);
      assert.ok(pets[0]!.file.startsWith("pets/"));
    }
    assert.ok(boss.forms.length >= 1 && boss.forms.every((f) => f.site.id > 0), `${boss.slug}: form without a site id`);
  }
});

test("model files resolve under the versioned asset route", () => {
  assert.match(ASSET_BASE, /^\/models3d\/v\d+$/);
  for (const boss of BOSSES) {
    for (const drop of boss.drops) assert.match(drop.file, /^(items|pets)\/[a-z0-9-]+$/);
  }
  assert.ok(ARMOURY.length >= 6);
});

test("findBoss resolves a raid by the id and name the site tracks it under", () => {
  assert.equal(findBoss(13696, "Chambers of Xeric")?.slug, "great-olm");
  assert.equal(findBoss(900006, "Fractured Archive")?.slug, "ocellus");
  assert.equal(findBoss(0, "The Fractured Archive")?.slug, "ocellus");
});

test("findBoss resolves a variant to its boss", () => {
  assert.equal(findBoss(9416, "Phosani's Nightmare")?.slug, "the-nightmare");
  assert.equal(findBoss(11992, "Artio")?.slug, "callisto");
});

test("findBoss ignores a level suffix and returns null for the unknown", () => {
  assert.equal(findBoss(0, "Doom of Mokhaiotl (Level 8+)")?.slug, "doom-of-mokhaiotl");
  assert.equal(findBoss(1, "Goblin"), null);
});

test("findItem matches by id, then by name, including the uncharged spelling", () => {
  assert.equal(findItem(20997, "anything")?.name, "Twisted bow");
  assert.equal(findItem(null, "Scythe of vitur (uncharged)")?.name, "Scythe of vitur");
  assert.equal(findItem(null, "Scythe of vitur")?.name, "Scythe of vitur");
  assert.equal(findItem(1, "Not an item"), null);
});
