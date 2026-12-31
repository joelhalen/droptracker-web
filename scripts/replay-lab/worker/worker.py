#!/usr/bin/env python3
"""Makes videos of replay-lab clips. Runs on a rented machine, not on our servers.

Asks the render queue for the next job. A video: plays its clip in headless
Chromium with the viewer page (cdp.py, export.js) and sends the MP4 back. A
clip to prepare: turns the plugin's recording into the file the viewer plays
(baker/, Java) and sends that back. A preview picture: prepares the recording,
opens it the same way, and sends one frame back as a JPEG (still.js).

The queue, all under RENDER_URL and with the key as a Bearer token:
  GET  /next?prepare=1&poster=1
                     204, or 200 {"id", "from", "name", "moments", "max_bytes"},
                         or {"kind": "prepare", "id", "group", "max_bytes"},
                         or {"kind": "poster", "id", "at", "max_bytes"}
  GET  /{id}         the clip (.bundle.gz)
  POST /{id}         the MP4; 404 means the job is gone
  POST /{id}/failed  why it could not be made, as text
  GET, POST /prepare/{id}, POST /prepare/{id}/failed   the same for preparing;
                     ?from= is where the moment starts, ?retry=1 is "not its fault"
  GET, POST /poster/{id}, POST /poster/{id}/failed     the recording, and its picture

A clip may hold other players' names and chat. Nothing from inside a clip is
ever printed, and its files are gone as soon as the video has been sent.
 One clip at a time per CPU. When there has been nothing to do for
IDLE seconds it exits, which stops the machine and its bill; the website's
converter starts the machine again when a new clip arrives.

env: RENDER_URL  the queue
     RENDER_KEY  the workers' key (the queue keeps its hash)
"""
import json
import os
import re
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request

URL = os.environ["RENDER_URL"].rstrip("/")
KEY = os.environ["RENDER_KEY"]
IDLE = int(os.environ.get("IDLE", "45"))
WORKERS = int(os.environ.get("WORKERS") or os.cpu_count() or 1)
HERE = os.path.dirname(os.path.abspath(__file__))
# Each takes two CPUs and up to half a GB for a few seconds.
BAKING = threading.Semaphore(max(1, (os.cpu_count() or 1) // 2))
BAKE_SECONDS = 240


def ask(path, data=None, timeout=120, kind="video/mp4"):
    headers = {"Authorization": "Bearer " + KEY, "User-Agent": "replay-render/1"}
    if data is not None:
        headers["Content-Type"] = kind
    with urllib.request.urlopen(urllib.request.Request(URL + path, data=data, headers=headers), timeout=timeout) as r:
        return r.status, r.read()


def ffmpeg(*args):
    done = subprocess.run(["ffmpeg", "-v", "error", "-y", *args], capture_output=True, text=True, timeout=900)
    if done.returncode:
        raise RuntimeError("ffmpeg failed: " + done.stderr[-200:].replace("\n", " "))


def encode(source, out, limit, folder):
    """Makes the finished video from what the page wrote. Raises if it cannot fit the limit.

    The page's encoder (Chromium's) is quick and rough: at a size Discord takes,
    it smears textures and anything that moves. So export.js asks it for far
    more bits than the video may keep, and x264 makes the real one from that,
    which at the same size is about 5 dB closer to what the game drew. Sound
    becomes AAC (Chromium on Linux writes Opus, which iPhones will not play),
    and the index moves to the front so playing starts before it has all arrived.
    """
    seconds = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", source],
                                   capture_output=True, text=True, timeout=60).stdout.strip() or 0)
    if seconds <= 0:
        raise RuntimeError("the video has no length")
    picture = ["-i", source, "-c:v", "libx264", "-preset", "medium", "-threads", "2", "-pix_fmt", "yuv420p"]
    finish = ["-c:a", "aac", "-movflags", "+faststart", out]
    # As good as the eye can tell, whatever size that comes to. Not worth trying
    # when the limit leaves under 1.2 Mbit/s: it would only be thrown away.
    if not limit or limit * 8 / seconds > 1_200_000:
        ffmpeg(*picture, "-crf", "18", "-b:a", "128k", *finish)
        if not limit or os.path.getsize(out) <= limit:
            return
    # Else the best that fits: two passes spend the bits where the picture needs them.
    sound, log = 96_000, os.path.join(folder, "passes")
    for share in (0.95, 0.85, 0.7):
        rate = int(limit * 8 * share / seconds) - sound
        if rate < 150_000:
            break
        ffmpeg(*picture, "-b:v", str(rate), "-pass", "1", "-passlogfile", log, "-an", "-f", "null", "-")
        ffmpeg(*picture, "-b:v", str(rate), "-pass", "2", "-passlogfile", log, "-b:a", str(sound), *finish)
        if os.path.getsize(out) <= limit:
            return
    raise RuntimeError(f"a {seconds:.0f} second video does not fit in {limit / 1e6:.1f} MB")


def render(job, folder, port):
    """The clip as an MP4 that phones can play, or raises."""
    bundle, raw, out = (os.path.join(folder, n) for n in ("clip.bundle.gz", "raw.mp4", "out.mp4"))
    with open(bundle, "wb") as f:
        f.write(ask("/" + job["id"])[1])
    if not os.path.getsize(bundle):
        raise RuntimeError("the clip was empty")
    # The page gets a made-up clip id (cdp.py's), so a job's id can be anything.
    env = dict(os.environ, PORT=str(port), WAIT="4", MP4=raw, FLAGS="--disable-dev-shm-usage",
               META=json.dumps({k: job.get(k) for k in ("from", "name", "moments")}),
               # The page picks the size and frame rate that look best within the limit.
               VIDEO=json.dumps({"best": True, "bytes": int(job.get("max_bytes") or 0)}))
    env.pop("RENDER_KEY")
    said = subprocess.run([sys.executable, "cdp.py", "site", "export.js", bundle], cwd=HERE, env=env,
                          capture_output=True, text=True, timeout=1500).stdout
    if not os.path.isfile(raw) or os.path.getsize(raw) < 1000:
        raise RuntimeError("the page made no video")
    encode(raw, out, int(job.get("max_bytes") or 0), folder)
    timing = [line for line in said.splitlines() if line.startswith("wall ")]
    with open(out, "rb") as f:
        return f.read(), timing[-1] if timing else ""


def poster(job, folder, port):
    """One frame of the recording as a JPEG, without other players' names, or raises."""
    bundle, start = prepare({"id": job["id"]}, folder, "/poster/")
    clip, script, out = (os.path.join(folder, n) for n in ("clip.bundle.gz", "still.js", "out.jpg"))
    with open(clip, "wb") as f:
        f.write(bundle)
    with open(os.path.join(HERE, "still.js")) as f, open(script, "w") as to:
        to.write(f"window.AT={int(job.get('at') or 0)};window.MOST={int(job.get('max_bytes') or 300_000)};\n{f.read()}")
    env = dict(os.environ, PORT=str(port), WAIT="2", MP4=out, FLAGS="--disable-dev-shm-usage",
               META=json.dumps({"from": start, "moments": []}))
    env.pop("RENDER_KEY")
    subprocess.run([sys.executable, "cdp.py", "site", script, clip], cwd=HERE, env=env, capture_output=True, timeout=180)
    if not os.path.isfile(out) or os.path.getsize(out) < 1000:
        raise RuntimeError("the page made no picture")
    with open(out, "rb") as f:
        return f.read()


class Machine(Exception):
    """This machine failed, not the recording: the queue may try it again."""


def prepare(job, folder, queue="/prepare/"):
    """The recording as the file the viewer plays, and where its moment starts in ms."""
    source, out = os.path.join(folder, "clip.json.gz"), os.path.join(folder, "clip.bundle")
    with open(source, "wb") as f:
        f.write(ask(queue + job["id"])[1])
    env = {k: v for k, v in os.environ.items() if k != "RENDER_KEY"}
    with BAKING:
        try:
            said = subprocess.run(
                ["java", *(["-Dgroup=1"] if job.get("group") else []), "-Xmx1g", "-XX:ActiveProcessorCount=2",
                 "-Dorg.slf4j.simpleLogger.defaultLogLevel=warn", "-cp", "classes:lib/*", "se.sandr.killcam.LabBake",
                 "cache/cache", "243", source, out],
                cwd=os.path.join(HERE, "baker"), env=env, capture_output=True, text=True, timeout=BAKE_SECONDS)
        except FileNotFoundError:
            raise Machine("java is missing")
        except subprocess.TimeoutExpired:
            raise RuntimeError(f"not ready after {BAKE_SECONDS} seconds")
    if said.returncode in (-9, 137) or "OutOfMemoryError" in said.stderr:
        raise Machine("out of memory")
    if said.returncode or not os.path.isfile(out + ".gz") or os.path.getsize(out + ".gz") < 1000:
        # The name of the error only: its message could quote the recording.
        error = re.findall(r"^(?:Exception in thread \"[^\"]*\" |Caused by: )([\w.$]+)", said.stderr, re.M)
        raise RuntimeError("could not read the recording" + (f" ({error[-1]})" if error else ""))
    start = re.search(r"^clip .* from (\d+) ms", said.stdout, re.M)
    with open(out + ".gz", "rb") as f:
        bundle = f.read()
    limit = int(job.get("max_bytes") or 0)
    if limit and len(bundle) > limit:
        raise RuntimeError(f"{len(bundle) / 1e6:.1f} MB is too large")
    return bundle, int(start.group(1)) if start else 0


def work(n):
    quiet_since, turn = time.time(), 0
    while time.time() - quiet_since < IDLE:
        try:
            status, body = ask("/next?prepare=1&poster=1", timeout=30)
        except (urllib.error.URLError, OSError) as e:
            print(f"worker {n}: could not ask for work: {e}", flush=True)
            time.sleep(5)
            continue
        if status != 200:
            time.sleep(3)
            continue
        try:
            job = json.loads(body)
            job["id"] = str(job["id"])
            if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]*", job["id"]) or ".." in job["id"]:
                raise ValueError
            kind = job.get("kind", "video")
            preparing = kind == "prepare"
            path = {"video": "/", "prepare": "/prepare/", "poster": "/poster/"}[kind] + job["id"]
        except (ValueError, KeyError, TypeError):
            print(f"worker {n}: the queue's answer was not a job", flush=True)
            time.sleep(5)
            continue
        started, turn = time.time(), turn + 1
        try:
            with tempfile.TemporaryDirectory() as folder:
                if preparing:
                    made, start = prepare(job, folder)
                    note = "prepared"
                elif kind == "poster":
                    made, note = poster(job, folder, 9000 + n * 2000 + turn % 900), "picture"
                else:
                    made, note = render(job, folder, 9000 + n * 2000 + turn % 900)
            if preparing:
                ask(f"{path}?from={start}", data=made, timeout=300, kind="application/gzip")
            else:
                ask(path, data=made, timeout=300, kind="image/jpeg" if kind == "poster" else "video/mp4")
            print(f"worker {n}: {job['id']} done in {time.time() - started:.0f}s, {len(made) / 1e6:.1f} MB, {note}", flush=True)
        except Exception as e:  # One bad clip must not stop the others.
            gone = isinstance(e, urllib.error.HTTPError) and e.code == 404
            why = "the job is gone" if gone else f"{type(e).__name__}: {e}"[:300]
            print(f"worker {n}: {job['id']} failed after {time.time() - started:.0f}s: {why}", flush=True)
            if not gone:
                try:
                    # Losing the connection says nothing about the recording.
                    refused = isinstance(e, urllib.error.HTTPError) and e.code < 500
                    again = preparing and isinstance(e, (Machine, OSError)) and not refused
                    ask(f"{path}/failed" + ("?retry=1" if again else ""), data=why.encode(), timeout=30, kind="text/plain; charset=utf-8")
                except (urllib.error.URLError, OSError):
                    pass  # The queue hands it out again by itself after a while.
        quiet_since = time.time()


def main():
    print(f"render worker: {WORKERS} at a time, {URL}", flush=True)
    threads = [threading.Thread(target=work, args=(n,)) for n in range(WORKERS)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    print("nothing left to do", flush=True)


if __name__ == "__main__":
    main()
