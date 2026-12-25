import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, readdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Replay lab: a private feasibility demo of 3D fight replays, at /replay-lab.
 *
 * Clips arrive from a test build of the plugin into `inbox/`; a systemd path
 * unit (scripts/replay-lab/) has the dev box turn each into a bundle in
 * `clips/`. Nothing here touches the database or the submission pipeline.
 *
 * The files are build output from outside this repo, so they live on disk next
 * to the other out-of-repo builds instead of in `public/`, where anyone could
 * fetch them.
 */
export const REPLAY_LAB_DIR = "/var/www/droptracker-replay-lab";

const FILES: Readonly<Record<string, { name: string; type: string }>> = {
  "": { name: "index.html", type: "text/html; charset=utf-8" },
  viewer: { name: "viewer.js", type: "text/javascript; charset=utf-8" },
  runtime: { name: "runtime.js", type: "text/javascript; charset=utf-8" },
  wasm: { name: "viewer.wasm", type: "application/wasm" },
  doom: { name: "doom.bundle.gz", type: "application/gzip" },
  gauntlet: { name: "gauntlet.bundle.gz", type: "application/gzip" },
  obor: { name: "obor.bundle.gz", type: "application/gzip" },
  client: { name: "client.zip", type: "application/zip" },
};

const CLIP_ID = /^\d{14}-[0-9a-f]{8}$/;
const MAX_WAITING = 10;
export const MAX_CLIP_BYTES = 4 * 1024 * 1024;

/** The file behind a /replay-lab path. Only listed names resolve, so a request
 *  can never reach another path on disk. */
export function replayLabFile(segments: readonly string[] | undefined) {
  const key = (segments ?? []).join("/");
  if (segments?.length === 2 && segments[0] === "clip" && CLIP_ID.test(segments[1]!))
    return { name: `clips/${segments[1]}.bundle.gz`, type: "application/gzip" };
  return Object.hasOwn(FILES, key) ? FILES[key]! : null;
}

/** Newest first: what the converter has written about each clip, and what it has yet to do. */
export async function replayLabClips(dir = REPLAY_LAB_DIR) {
  const list = (sub: string) => readdir(path.join(dir, sub)).catch(() => [] as string[]);
  const ids = (names: string[], end: string) =>
    names.filter((n) => n.endsWith(end) && CLIP_ID.test(n.slice(0, -end.length))).map((n) => n.slice(0, -end.length));
  const done = await Promise.all(
    ids(await list("clips"), ".json").map(async (id) => {
      try {
        return { ...JSON.parse(await readFile(path.join(dir, "clips", `${id}.json`), "utf8")), id };
      } catch {
        return { id, error: "unreadable" };
      }
    }),
  );
  const known = new Set(done.map((c) => c.id));
  const waiting = ids(await list("inbox"), ".json.gz").filter((id) => !known.has(id));
  return [...done, ...waiting.map((id) => ({ id, waiting: true }))].sort((a, b) => b.id.localeCompare(a.id));
}

/** Only the test build carries the key; the server keeps its hash. */
export async function replayLabKeyOk(header: string | null, dir = REPLAY_LAB_DIR) {
  const given = /^Bearer (\S{32,128})$/.exec(header ?? "")?.[1];
  const want = (await readFile(path.join(dir, "upload-key.sha256"), "utf8").catch(() => "")).trim();
  if (!given || !/^[0-9a-f]{64}$/.test(want)) return false;
  return timingSafeEqual(createHash("sha256").update(given).digest(), Buffer.from(want, "hex"));
}

/** Queues an uploaded clip. Returns its id, or the HTTP status to refuse it with. */
export async function replayLabStore(body: Uint8Array, dir = REPLAY_LAB_DIR): Promise<string | number> {
  if (body.length > MAX_CLIP_BYTES) return 413;
  if (body[0] !== 0x1f || body[1] !== 0x8b) return 415;
  const inbox = path.join(dir, "inbox");
  await mkdir(inbox, { recursive: true });
  if ((await readdir(inbox)).length >= MAX_WAITING) return 429;
  const id = `${new Date().toISOString().replace(/\D/g, "").slice(0, 14)}-${randomBytes(4).toString("hex")}`;
  // Written beside the inbox and moved in, so the converter never sees half a file.
  const part = path.join(dir, `${id}.part`);
  await writeFile(part, body);
  await rename(part, path.join(inbox, `${id}.json.gz`));
  return id;
}
