#!/usr/bin/env python3
"""Makes videos of replay-lab clips. Runs on a rented machine, not on our servers.

Asks the website for the next clip without a video, plays it in headless
Chromium with the same page testers use (cdp.py, export.js), and sends the
video back. One clip at a time per CPU. When there has been nothing to do for
IDLE seconds it exits, which stops the machine and its bill; the website's
converter starts the machine again when a new clip arrives.

env: RENDER_URL  https://<site>/replay-lab/render
     RENDER_KEY  the workers' key (the site keeps its hash in render-key.sha256)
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


def ask(path, data=None, timeout=120):
    headers = {"Authorization": "Bearer " + KEY, "User-Agent": "replay-render/1"}
    if data is not None:
        headers["Content-Type"] = "video/mp4"
    with urllib.request.urlopen(urllib.request.Request(URL + path, data=data, headers=headers), timeout=timeout) as r:
        return r.status, r.read()


def render(job, folder, port):
    """The clip as an MP4 that phones can play, or raises."""
    bundle, raw, out = (os.path.join(folder, n) for n in ("clip.bundle.gz", "raw.mp4", "out.mp4"))
    with open(bundle, "wb") as f:
        f.write(ask("/" + job["id"])[1])
    env = dict(os.environ, PORT=str(port), WAIT="4", MP4=raw, FLAGS="--disable-dev-shm-usage",
               META=json.dumps({k: job[k] for k in ("id", "from", "name", "moments")}))
    env.pop("RENDER_KEY")
    said = subprocess.run([sys.executable, "cdp.py", "site", "export.js", bundle], cwd=HERE, env=env,
                          capture_output=True, text=True, timeout=1500).stdout
    if not os.path.isfile(raw) or os.path.getsize(raw) < 1000:
        raise RuntimeError("no video: " + said[-400:].replace("\n", " "))
    # Chromium on Linux can only write Opus sound, which iPhones will not play, so
    # the sound is redone as AAC. The picture is copied as it is, and the index
    # moves to the front so the video starts playing before it has all arrived.
    done = subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", raw, "-c:v", "copy", "-c:a", "aac", "-b:a", "128k",
                           "-movflags", "+faststart", out], capture_output=True, text=True, timeout=300)
    if done.returncode:
        raise RuntimeError("ffmpeg: " + done.stderr[-300:])
    with open(out, "rb") as f:
        return f.read(), said.strip().splitlines()[-1] if said.strip() else ""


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
        job, started, turn = json.loads(body), time.time(), turn + 1
        try:
            with tempfile.TemporaryDirectory() as folder:
                video, note = render(job, folder, 9000 + n * 2000 + turn % 900)
            ask("/" + job["id"], data=video, timeout=300)
            print(f"worker {n}: {job['id']} done in {time.time() - started:.0f}s, {len(video) / 1e6:.1f} MB, {note}", flush=True)
        except Exception as e:  # One bad clip must not stop the others. The site hands it out once more later.
            print(f"worker {n}: {job['id']} failed after {time.time() - started:.0f}s: {type(e).__name__}: {e}", flush=True)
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
