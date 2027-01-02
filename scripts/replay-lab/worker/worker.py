#!/usr/bin/env python3
"""Makes videos of replay-lab clips. Runs on a rented machine, not on our servers.

Asks the render queue for the next job. A video: draws its clip with the
viewer's own engine, straight into ffmpeg (java/ClipVideo.java), and sends the
MP4 back. A clip to prepare: turns the plugin's recording into the file the
viewer plays (baker/, Java) and sends that back. A preview picture: prepares
the recording, draws one frame and sends it back as a JPEG.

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


# Four clips at 1.2 GB fit this machine beside their encoders, and one may have more.
HEAP, LARGE_HEAP, LARGE = "-Xmx1200m", "-Xmx3g", threading.Lock()


def draw(kind, clip, out, at, limit, timeout, *options, heap=HEAP):
    """Runs ClipVideo. Returns its line of numbers, or raises."""
    env = {k: v for k, v in os.environ.items() if k != "RENDER_KEY"}
    done = subprocess.run(["java", heap, "-XX:+UseSerialGC", *options, "-cp", "../video:classes:lib/*", "se.sandr.killcam.ClipVideo",
                           kind, clip, out, str(int(at or 0)), str(int(limit or 0))],
                          cwd=os.path.join(HERE, "baker"), env=env, capture_output=True, text=True, timeout=timeout)
    if "OutOfMemoryError" in done.stderr and heap == HEAP:
        with LARGE:
            return draw(kind, clip, out, at, limit, timeout, heap=LARGE_HEAP)
    if done.returncode or not os.path.isfile(out) or os.path.getsize(out) < 1000:
        # The name of the error only: its message could quote the clip. Ours say nothing of it.
        error = re.findall(r'^Exception in thread "[^"]*" ([\w.$]+)(: (?:ffmpeg failed|drawing failed: \w+|too long for the size limit)$)?', done.stderr, re.M)
        raise RuntimeError(f"no {kind} was made" + (f" ({''.join(error[-1])})" if error else ""))
    return done.stdout.strip().splitlines()[-1]


DRAWING, drawing = threading.Lock(), 0


def render(job, folder):
    """The clip as an MP4 that phones can play, or raises."""
    global drawing
    bundle, out = (os.path.join(folder, n) for n in ("clip.bundle.gz", "out.mp4"))
    with open(bundle, "wb") as f:
        f.write(ask("/" + job["id"])[1])
    if not os.path.getsize(bundle):
        raise RuntimeError("the clip was empty")
    limit = int(job.get("max_bytes") or 0)
    with DRAWING:
        drawing += 1
        alone = drawing == 1
    try:
        # A clip that has the machine to itself is drawn two frames at a time.
        note = draw("video", bundle, out, job.get("from"), limit, 1500, f"-Dlanes={2 if alone else 1}", f"-Dthreads={4 if alone else 2}")
    finally:
        with DRAWING:
            drawing -= 1
    if limit and os.path.getsize(out) > limit:
        raise RuntimeError(f"{os.path.getsize(out) / 1e6:.1f} MB does not fit in {limit / 1e6:.1f} MB")
    with open(out, "rb") as f:
        return f.read(), note


def poster(job, folder):
    """One frame of the recording as a JPEG, without other players' names, or raises."""
    bundle, start = prepare({"id": job["id"]}, folder, "/poster/")
    clip, out = (os.path.join(folder, n) for n in ("clip.bundle.gz", "out.jpg"))
    with open(clip, "wb") as f:
        f.write(bundle)
    draw("still", clip, out, max(start, int(job.get("at") or 0)), job.get("max_bytes") or 300_000, 180)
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
                 "-Dorg.slf4j.simpleLogger.defaultLogLevel=warn", "-cp", "../video:classes:lib/*", "se.sandr.killcam.ClipPopup",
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
    quiet_since = time.time()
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
        started = time.time()
        try:
            with tempfile.TemporaryDirectory() as folder:
                if preparing:
                    made, start = prepare(job, folder)
                    note = "prepared"
                elif kind == "poster":
                    made, note = poster(job, folder), "picture"
                else:
                    made, note = render(job, folder)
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
