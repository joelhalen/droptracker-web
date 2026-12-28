import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { mkdir, open, readFile, readdir, rename, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { constants, inflateRawSync } from "node:zlib";

/**
 * Replay lab: a test of 3D fight replays, at /replay-lab, for Bug Testers and
 * site admins. A tester sees the clips from their own accounts; a site admin
 * sees every clip.
 *
 * Clips arrive from a test build of the plugin into `inbox/`; a systemd path
 * unit (scripts/replay-lab/) has the dev box turn each into a bundle in
 * `clips/`. Nothing here touches the database or the submission pipeline.
 *
 * Each finished clip is also made into a video, by render workers on rented
 * machines (scripts/replay-lab/worker/). A worker asks for the next clip,
 * downloads it and sends the video back, all with the render key. The video
 * lands next to the clip as `clips/{id}.mp4`.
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
  mp4: { name: "mp4.js", type: "text/javascript; charset=utf-8" },
  wasm: { name: "viewer.wasm", type: "application/wasm" },
  doom: { name: "doom.bundle.gz", type: "application/gzip" },
  gauntlet: { name: "gauntlet.bundle.gz", type: "application/gzip" },
  obor: { name: "obor.bundle.gz", type: "application/gzip" },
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
  if (segments?.length === 2 && segments[0] === "video" && CLIP_ID.test(segments[1]!))
    return { name: `clips/${segments[1]}.mp4`, type: "video/mp4" };
  return Object.hasOwn(FILES, key) ? FILES[key]! : null;
}

/**
 * Who is looking. A site admin sees every clip. A tester sees the clips whose
 * player is one of their own accounts.
 *
 * The name comes from the clip itself, and every test build uploads with the
 * same key. So a tester could put a clip under someone else's name, but can
 * never read a clip that is not under their own.
 */
export type ReplayLabViewer = { all: true } | { all: false; names: readonly string[] };

/** The game treats spaces, underscores and hyphens in a name as the same. */
const plainName = (name: string) => name.replace(/[\u00a0_-]/g, " ").trim().toLowerCase();

export function replayLabOwns(viewer: ReplayLabViewer, clipName: unknown) {
  if (viewer.all) return true;
  if (typeof clipName !== "string" || !plainName(clipName)) return false;
  return viewer.names.some((n) => plainName(n) === plainName(clipName));
}

/** The id of the clip a /replay-lab path asks for, as a clip or as its video, if it asks for one. */
export function replayLabClipId(segments: readonly string[] | undefined) {
  const [kind, id] = segments ?? [];
  return segments?.length === 2 && (kind === "clip" || kind === "video") && CLIP_ID.test(id!) ? id! : null;
}

/** Whether this viewer may open a finished clip. An unreadable clip belongs to nobody. */
export async function replayLabMayOpen(viewer: ReplayLabViewer, id: string, dir = REPLAY_LAB_DIR) {
  if (viewer.all) return true;
  if (!CLIP_ID.test(id)) return false;
  try {
    return replayLabOwns(viewer, JSON.parse(await readFile(path.join(dir, "clips", `${id}.json`), "utf8")).name);
  } catch {
    return false;
  }
}

/** Whose clip is waiting in the inbox. The plugin writes the name first, so the start of the file is enough. */
async function waitingName(file: string) {
  try {
    const handle = await open(file);
    try {
      const head = Buffer.alloc(2048);
      const { bytesRead } = await handle.read(head, 0, head.length, 0);
      // Past the ten byte gzip header; the plugin sets none of its optional fields.
      const text = inflateRawSync(head.subarray(10, bytesRead), { finishFlush: constants.Z_SYNC_FLUSH }).toString("utf8");
      const found = /"name":("(?:[^"\\]|\\.){1,40}")/.exec(text);
      return found ? (JSON.parse(found[1]!) as string) : null;
    } finally {
      await handle.close();
    }
  } catch {
    return null;
  }
}

/** Newest first: what the converter has written about each clip, and what it has yet to do. */
export async function replayLabClips(dir = REPLAY_LAB_DIR, viewer: ReplayLabViewer = { all: true }) {
  const list = (sub: string) => readdir(path.join(dir, sub)).catch(() => [] as string[]);
  const ids = (names: string[], end: string) =>
    names.filter((n) => n.endsWith(end) && CLIP_ID.test(n.slice(0, -end.length))).map((n) => n.slice(0, -end.length));
  const files = await list("clips");
  const videos = new Set(ids(files, ".mp4"));
  const done = await Promise.all(
    ids(files, ".json").map(async (id) => {
      try {
        const said = JSON.parse(await readFile(path.join(dir, "clips", `${id}.json`), "utf8"));
        return { ...said, id, ...(videos.has(id) ? { video: true } : {}) };
      } catch {
        return { id, error: "unreadable" };
      }
    }),
  );
  const known = new Set(done.map((c) => c.id));
  let waiting = ids(await list("inbox"), ".json.gz").filter((id) => !known.has(id));
  if (!viewer.all) {
    const whose = await Promise.all(waiting.map((id) => waitingName(path.join(dir, "inbox", `${id}.json.gz`))));
    waiting = waiting.filter((_, i) => replayLabOwns(viewer, whose[i]));
  }
  return [...done.filter((c) => replayLabOwns(viewer, c.name)), ...waiting.map((id) => ({ id, waiting: true }))].sort(
    (a, b) => b.id.localeCompare(a.id),
  );
}

async function keyOk(header: string | null, file: string) {
  const given = /^Bearer (\S{32,128})$/.exec(header ?? "")?.[1];
  const want = (await readFile(file, "utf8").catch(() => "")).trim();
  if (!given || !/^[0-9a-f]{64}$/.test(want)) return false;
  return timingSafeEqual(createHash("sha256").update(given).digest(), Buffer.from(want, "hex"));
}

/** Only the test build carries the key; the server keeps its hash. */
export const replayLabKeyOk = (header: string | null, dir = REPLAY_LAB_DIR) =>
  keyOk(header, path.join(dir, "upload-key.sha256"));

/** The render workers have a key of their own, so a leaked test build cannot read clips. */
export const replayLabRenderKeyOk = (header: string | null, dir = REPLAY_LAB_DIR) =>
  keyOk(header, path.join(dir, "render-key.sha256"));

export const MAX_VIDEO_BYTES = 96 * 1024 * 1024;
/** A worker that has not sent the video back in this long is taken to have died. */
const RENDER_CLAIM_MS = 15 * 60_000;
const RENDER_TRIES = 2;

/**
 * Hands a worker the newest clip that has no video yet, or null. A clip is
 * handed out by creating `clips/{id}.try{n}`, which only one caller can do, so
 * two workers never get the same clip. After RENDER_TRIES it is left alone.
 */
export async function replayLabRenderNext(dir = REPLAY_LAB_DIR, now = Date.now()) {
  const clips = path.join(dir, "clips");
  const files = new Set(await readdir(clips).catch(() => [] as string[]));
  const waiting = [...files]
    .filter((n) => n.endsWith(".bundle.gz") && CLIP_ID.test(n.slice(0, -10)))
    .map((n) => n.slice(0, -10))
    .filter((id) => !files.has(`${id}.mp4`))
    .sort()
    .reverse();
  next: for (const id of waiting) {
    for (let n = 1; n <= RENDER_TRIES; n++) {
      const claim = path.join(clips, `${id}.try${n}`);
      if (files.has(`${id}.try${n}`)) {
        const made = await stat(claim).then((s) => s.mtimeMs, () => now);
        if (now - made < RENDER_CLAIM_MS) continue next;
        continue;
      }
      try {
        await writeFile(claim, "", { flag: "wx" });
      } catch {
        continue next;
      }
      try {
        const said = JSON.parse(await readFile(path.join(clips, `${id}.json`), "utf8"));
        return { id, from: Number(said.from) || 0, name: said.name ?? null, moments: said.moments ?? [] };
      } catch {
        continue next;
      }
    }
  }
  return null;
}

/** The clip a worker was handed, for it to download. */
export function replayLabRenderFile(id: string) {
  return CLIP_ID.test(id) ? { name: `clips/${id}.bundle.gz`, type: "application/gzip" } : null;
}

/** Keeps a worker's video. Returns true, or the HTTP status to refuse it with. */
export async function replayLabRenderStore(id: string, body: Uint8Array, dir = REPLAY_LAB_DIR): Promise<true | number> {
  if (!CLIP_ID.test(id)) return 404;
  if (body.length > MAX_VIDEO_BYTES) return 413;
  // Every MP4 starts with a box named "ftyp".
  if (body.length < 12 || Buffer.from(body.subarray(4, 8)).toString("latin1") !== "ftyp") return 415;
  const clips = path.join(dir, "clips");
  // Pruned while it was being made.
  if (!(await stat(path.join(clips, `${id}.bundle.gz`)).catch(() => null))) return 404;
  const part = path.join(dir, `${id}.mp4.part`);
  await writeFile(part, body);
  await rename(part, path.join(clips, `${id}.mp4`));
  return true;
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
