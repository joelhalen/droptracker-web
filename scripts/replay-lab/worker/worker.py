#!/usr/bin/env python3
"""Makes videos of replay-lab clips. Runs on a rented machine, not on our servers.

Asks the render queue for the next job, plays its clip in headless Chromium
with the viewer page (cdp.py, export.js), and sends the video back.

The queue, all under RENDER_URL and with the key as a Bearer token:
  GET  /next         204, or 200 {"id", "from", "name", "moments", "max_bytes"}
  GET  /{id}         the clip (.bundle.gz)
  POST /{id}         the MP4; 404 means the job is gone
  POST /{id}/failed  why it could not be made, as text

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


def fit(source, out, limit):
    """Encodes the video again, smaller, until it is under the limit. Raises if it cannot be."""
    seconds = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", source],
                                   capture_output=True, text=True, timeout=60).stdout.strip() or 0)
    if seconds <= 0:
        raise RuntimeError("the video has no length")
    sound = 96_000
    for share in (0.92, 0.78, 0.62):
        picture = int(limit * 8 * share / seconds) - sound
        if picture < 150_000:
            break
        ffmpeg("-i", source, "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-b:v", str(picture),
               "-maxrate", str(picture), "-bufsize", str(picture * 2), "-c:a", "aac", "-b:a", str(sound),
               "-movflags", "+faststart", out)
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
               META=json.dumps({k: job.get(k) for k in ("from", "name", "moments")}))
    env.pop("RENDER_KEY")
    said = subprocess.run([sys.executable, "cdp.py", "site", "export.js", bundle], cwd=HERE, env=env,
                          capture_output=True, text=True, timeout=1500).stdout
    if not os.path.isfile(raw) or os.path.getsize(raw) < 1000:
        raise RuntimeError("the page made no video")
    # Chromium on Linux can only write Opus sound, which iPhones will not play, so
    # the sound is redone as AAC. The picture is copied as it is, and the index
    # moves to the front so the video starts playing before it has all arrived.
    ffmpeg("-i", raw, "-c:v", "copy", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", out)
    limit = int(job.get("max_bytes") or 0)
    if limit and os.path.getsize(out) > limit:
        small = os.path.join(folder, "small.mp4")
        fit(out, small, limit)
        out = small
    timing = [line for line in said.splitlines() if line.startswith("wall ")]
    with open(out, "rb") as f:
        return f.read(), timing[-1] if timing else ""


def work(n):
    quiet_since, turn = time.time(), 0
    while time.time() - quiet_since < IDLE:
        try:
            status, body = ask("/next", timeout=30)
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
            if not job["id"].replace("-", "").isalnum():
                raise ValueError
        except (ValueError, KeyError, TypeError):
            print(f"worker {n}: the queue's answer was not a job", flush=True)
            time.sleep(5)
            continue
        started, turn = time.time(), turn + 1
        try:
            with tempfile.TemporaryDirectory() as folder:
                video, note = render(job, folder, 9000 + n * 2000 + turn % 900)
            ask("/" + job["id"], data=video, timeout=300)
            print(f"worker {n}: {job['id']} done in {time.time() - started:.0f}s, {len(video) / 1e6:.1f} MB, {note}", flush=True)
        except Exception as e:  # One bad clip must not stop the others.
            gone = isinstance(e, urllib.error.HTTPError) and e.code == 404
            why = "the job is gone" if gone else f"{type(e).__name__}: {e}"[:300]
            print(f"worker {n}: {job['id']} failed after {time.time() - started:.0f}s: {why}", flush=True)
            if not gone:
                try:
                    ask(f"/{job['id']}/failed", data=why.encode(), timeout=30, kind="text/plain; charset=utf-8")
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
