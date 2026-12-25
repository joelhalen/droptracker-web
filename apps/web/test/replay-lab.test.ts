import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { MAX_CLIP_BYTES, replayLabClips, replayLabFile, replayLabKeyOk, replayLabStore } from "@/lib/replay-lab";

test("replay lab serves only its listed files", () => {
  assert.equal(replayLabFile(undefined)?.name, "index.html");
  assert.equal(replayLabFile(["doom"])?.name, "doom.bundle.gz");
  for (const bad of [["..", "x"], ["index.html"], ["constructor"], ["doom", "x"], ["clip", "../upload-key.sha256"], ["clip", "x"], ["clip"], ["inbox"]])
    assert.equal(replayLabFile(bad), null);
});

const lab = () => mkdtemp(path.join(tmpdir(), "replay-lab-"));

test("uploads need the build's key", async () => {
  const dir = await lab();
  const key = "k".repeat(40);
  assert.equal(await replayLabKeyOk(`Bearer ${key}`, dir), false, "no key configured means closed");
  await writeFile(path.join(dir, "upload-key.sha256"), createHash("sha256").update(key).digest("hex") + "\n");
  assert.equal(await replayLabKeyOk(`Bearer ${key}`, dir), true);
  for (const bad of [null, "", key, "Bearer ", `Bearer ${"x".repeat(40)}`]) assert.equal(await replayLabKeyOk(bad, dir), false);
});

test("a stored clip is listed as waiting, then as whatever the converter wrote", async () => {
  const dir = await lab();
  const gz = new Uint8Array([0x1f, 0x8b, 8]);
  const id = (await replayLabStore(gz, dir)) as string;
  assert.deepEqual(await readdir(path.join(dir, "inbox")), [`${id}.json.gz`]);
  assert.deepEqual(await replayLabClips(dir), [{ id, waiting: true }]);
  assert.equal(replayLabFile(["clip", id])?.name, `clips/${id}.bundle.gz`);
  await mkdir(path.join(dir, "clips"));
  await writeFile(path.join(dir, "clips", `${id}.json`), '{"name":"A","from":5}');
  assert.deepEqual(await replayLabClips(dir), [{ name: "A", from: 5, id }]);
});

test("uploads are bounded", async () => {
  const dir = await lab();
  assert.equal(await replayLabStore(new Uint8Array([1, 2]), dir), 415);
  assert.equal(await replayLabStore(new Uint8Array(MAX_CLIP_BYTES + 1), dir), 413);
  for (let i = 0; i < 10; i++) assert.equal(typeof (await replayLabStore(new Uint8Array([0x1f, 0x8b]), dir)), "string");
  assert.equal(await replayLabStore(new Uint8Array([0x1f, 0x8b]), dir), 429);
});
