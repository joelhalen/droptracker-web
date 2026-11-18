/**
 * `GET /models3d/<version>/<folder>/<name>.(dtm|png)` — relays a 3D game model
 * (or its texture / portrait) from the image bucket.
 *
 * Same-origin for the same reason as `/api/models`: the viewer loads models with
 * `fetch` and uses the PNGs as WebGL textures, both of which need CORS, and the
 * bucket's CDN sends no CORS headers.
 *
 * Models are stored as opaque gzip objects (`<name>.dtm.gz`; the upload script
 * is kept with the model exporter). The CDN would inflate anything marked
 * `Content-Encoding: gzip` and serve it at full size, so the objects carry no
 * such mark and this route adds it: the bytes go bucket -> browser compressed
 * and untouched, and the browser inflates them.
 *
 * A path names one immutable file: a new export is uploaded under a new
 * version, never over an old one. Hence the one-year lifetime.
 */
import { gunzipSync } from "node:zlib";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const CDN_BASE = process.env.GAME_MODELS_CDN_BASE_URL ?? "https://video.droptracker.io/dt_game3d";

const VERSION_RE = /^v\d{1,4}$/;
/** Lowercase slugs and numeric ids only. Never interpolated into a URL unchecked. */
const NAME_RE = /^[a-z0-9][a-z0-9-]{0,80}$/;
const MODEL_FOLDERS = new Set(["bosses", "items", "item", "npc", "pets", "itempet"]);
const IMAGE_FOLDERS = new Set(["textures", "thumbs"]);

const IMMUTABLE = "public, max-age=31536000, immutable";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ version: string; path: string[] }> },
) {
  const { version, path } = await params;
  if (!VERSION_RE.test(version) || path.length !== 2) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  const [folder, file] = path as [string, string];
  const dot = file.lastIndexOf(".");
  const name = file.slice(0, dot);
  const ext = file.slice(dot + 1);
  const model = ext === "dtm" && MODEL_FOLDERS.has(folder);
  const image = ext === "png" && IMAGE_FOLDERS.has(folder);
  if (dot <= 0 || !NAME_RE.test(name) || (!model && !image)) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const upstream = `${CDN_BASE}/${version}/${folder}/${name}.${model ? "dtm.gz" : "png"}`;
  let res: Response;
  try {
    res = await fetch(upstream, { cache: "no-store" });
  } catch {
    return NextResponse.json({ error: "unavailable" }, { status: 502 });
  }
  if (!res.ok) {
    // Short-lived: a missing model may simply not be uploaded yet.
    return NextResponse.json(
      { error: "not found" },
      { status: res.status === 404 ? 404 : 502, headers: { "cache-control": "public, max-age=60" } },
    );
  }

  if (image) {
    return new NextResponse(res.body, {
      headers: { "content-type": "image/png", "cache-control": IMMUTABLE },
    });
  }

  const accepts = (request.headers.get("accept-encoding") ?? "").toLowerCase();
  if (accepts.includes("gzip")) {
    return new NextResponse(res.body, {
      headers: {
        "content-type": "application/octet-stream",
        "content-encoding": "gzip",
        vary: "Accept-Encoding",
        "cache-control": IMMUTABLE,
      },
    });
  }
  // A client that cannot take gzip (no browser, but tools): inflate it here.
  const inflated = gunzipSync(Buffer.from(await res.arrayBuffer()));
  return new NextResponse(inflated, {
    headers: {
      "content-type": "application/octet-stream",
      vary: "Accept-Encoding",
      "cache-control": IMMUTABLE,
    },
  });
}
