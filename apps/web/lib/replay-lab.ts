/**
 * Replay lab: a private feasibility demo of 3D fight replays, at /replay-lab.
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
};

/** The file behind a /replay-lab path. Only listed names resolve, so a request
 *  can never reach another path on disk. */
export function replayLabFile(segments: readonly string[] | undefined) {
  const key = (segments ?? []).join("/");
  return Object.hasOwn(FILES, key) ? FILES[key]! : null;
}
