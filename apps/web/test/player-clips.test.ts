import assert from "node:assert/strict";
import { test } from "node:test";
import {
  AdminClipsOverviewSchema,
  AdminClipsSchema,
  ClipLibrarySchema,
  type LibraryClip,
  PLAYER_CLIP_ID,
  PlayerClipDetailSchema,
} from "@droptracker/api-types";
import { mockAdminClips, mockAdminClipsOverview, mockClipLibrary } from "@/lib/mock-data";
import {
  CLIP_KINDS,
  clipKinds,
  clipLength,
  clipsAround,
  clipTitle,
  filterClips,
  OWN_CLIPS,
} from "@/lib/player-clips";

test("a clip list and an opened clip match the contract", () => {
  const list = ClipLibrarySchema.parse(mockClipLibrary());
  PlayerClipDetailSchema.parse({ ...list.clips[0], state: "ready", start: 37, error: null });
  assert.throws(() => PlayerClipDetailSchema.parse({ ...list.clips[0], state: "gone", start: 0, error: null }));
});

test("the staff page's data matches the contract", () => {
  AdminClipsSchema.parse(mockAdminClips());
  AdminClipsOverviewSchema.parse(mockAdminClipsOverview());
  AdminClipsOverviewSchema.parse({ ...mockAdminClipsOverview(), fly: null });
});

test("only a whole clip id passes, since it becomes part of a backend path", () => {
  assert.equal(PLAYER_CLIP_ID.test("20261228120000-0a1b2c3d"), true);
  for (const bad of ["", "../me", "20261228120000-0a1b2c3d/bundle", "x20261228120000-0a1b2c3d", "20261228120000-0A1B2C3D"])
    assert.equal(PLAYER_CLIP_ID.test(bad), false);
});

test("a clip is named after what it shows, once each", () => {
  const drop = { type: "DROP", name: "Drop: Dragon claws" };
  const clog = { type: "COLLECTION_LOG", name: "Collection log: Dragon claws" };
  assert.equal(clipTitle({ moments: [drop, clog, drop] }), "Drop: Dragon claws + Collection log: Dragon claws");
  assert.equal(clipTitle({ moments: [] }), null);
  assert.equal(clipLength(95), "1:35");
  assert.equal(clipLength(5), "0:05");
});

const clip = (n: number, player_id: number, type: string | null): LibraryClip => ({
  id: `2026122812000${n}-0a1b2c3d`,
  player_id,
  created_at: `2026-12-28T12:00:0${n}Z`,
  custom: type === null,
  moments: type ? [{ type, name: type }] : [],
  seconds: 20,
  poster: "ready",
  can_delete: true,
});
const CLIPS = [clip(5, 1, "DROP"), clip(4, 2, "DEATH"), clip(3, 1, null), clip(2, 1, "DEATH"), clip(1, 0, "PET")];
const times = (clips: LibraryClip[]) => clips.map((c) => c.id[13]).join("");

test("clips filter by account and by what they show, together", () => {
  assert.equal(times(filterClips(CLIPS, { account: null, kind: null })), "54321");
  assert.equal(times(filterClips(CLIPS, { account: 1, kind: null })), "532");
  assert.equal(times(filterClips(CLIPS, { account: 1, kind: "DEATH" })), "2");
  assert.equal(times(filterClips(CLIPS, { account: null, kind: OWN_CLIPS })), "3");
  assert.equal(times(filterClips(CLIPS, { account: 0, kind: null })), "1", "player 0 is an account too");
});

test("only the kinds a player has get a button", () => {
  assert.deepEqual(clipKinds(CLIPS).map((k) => [k.type, k.count]), [["DROP", 1], ["PET", 1], ["DEATH", 2], [OWN_CLIPS, 1]]);
  assert.deepEqual(clipKinds([]), []);
  assert.equal(new Set(CLIP_KINDS.map(([type]) => type)).size, CLIP_KINDS.length);
});

test("a clip's page leads to its neighbours, and to nothing for someone else's clip", () => {
  const at = (n: number, count: number) => {
    const { newer, older, more } = clipsAround(CLIPS, clip(n, 1, null).id, count);
    return [newer?.id[13] ?? null, older?.id[13] ?? null, times(more)];
  };
  assert.deepEqual(at(5, 2), [null, "4", "43"]);
  assert.deepEqual(at(3, 2), ["4", "2", "21"]);
  assert.deepEqual(at(1, 2), ["2", null, "32"], "the last one still has more to go on with");
  assert.deepEqual(at(3, 9), ["4", "2", "5421"]);
  assert.deepEqual(clipsAround(CLIPS, "20200101000000-0a1b2c3d"), { newer: null, older: null, more: [] });
});
